import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode } from '@/types';
import { availableProjectName, maxProjectArchiveBytes, type ProjectImportResult } from '@/utils/projectTransfer';
import packageJson from '../../package.json';
import { prisma } from './db';
import { EVIDENCE_ALLOWED_MIMES, resolveEvidencePath, resolveStoragePath, sanitizeFilename } from './documentsStorage';
import { writeSnapshots } from './metrics';
import { isAnalysable, matchComponents } from './osv';
import {
  archiveFile, buildProjectArchive, dropMissingEvidence, ProjectTransferError, readProjectArchive, rewriteReferences,
} from './projectArchive';
import { readBufferedDiagramPatches } from './redis';

const batchSize = 1000;

// ─── Export ──────────────────────────────────────────────────────────────────

/** The working version of a product as an archive. The caller has checked access. */
export async function exportProject(projectId: string): Promise<{ name: string; archive: Uint8Array; missingFiles: string[] }> {
  const { project, version, analyses, iecLevels, evidence } = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
      select: {
        name: true, description: true, notes: true, notesUpdatedByName: true, notesUpdatedAt: true, iec62443: true, gateFailOn: true,
        craClass: true, intendedPurpose: true, productFamily: true, supportPeriodEnd: true, supportPeriodRationale: true,
        operatingProfile: true, craChecklist: true, modelCheckDismissed: true, readiness: true, docData: true, sdlChecklist: true,
        diagrams: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, nodes: true, edges: true, viewport: true, createdAt: true } },
        documents: { where: { removedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, storagePath: true, size: true, createdAt: true } },
        threatLibrary: { orderBy: { createdAt: 'asc' }, select: { name: true, stride: true, cweId: true, description: true, componentTypeHint: true, createdAt: true } },
      },
    });
    const version = await tx.projectVersion.findFirst({
      where: { projectId, status: 'active' }, orderBy: { number: 'desc' },
      select: {
        id: true, label: true, securityRequirements: true,
        sboms: {
          orderBy: { uploadedAt: 'asc' },
          select: {
            fileName: true, part: true, format: true, uploadedAt: true,
            components: { select: { name: true, version: true, purl: true, key: true, type: true, cpe: true, supplier: true, licenses: true, hashes: true, direct: true } },
          },
        },
      },
    });
    const analyses = await tx.analysis.findMany({
      where: { projectId }, orderBy: { createdAt: 'asc' },
      select: {
        componentKey: true, vulnerabilityId: true, status: true, justification: true, remediationCategory: true, remediationDetails: true,
        remediationUrl: true, suppressed: true, updatedByName: true, createdAt: true,
        events: { orderBy: { at: 'asc' }, select: { at: true, actorName: true, change: true, comment: true } },
      },
    });
    const iecLevels = version ? await tx.iecLevelAssessment.findMany({
      where: { projectId, versionId: version.id, diagram: { deletedAt: null } },
      select: { diagramId: true, scopeType: true, scopeId: true, category: true, target: true, achieved: true, rationale: true, evidenceUrl: true, basis: true, assessorName: true, assessedAt: true },
    }) : [];
    const evidence = await tx.measureEvidence.findMany({
      where: { projectId, removedAt: null, diagram: { deletedAt: null } }, orderBy: { createdAt: 'asc' },
      select: { id: true, diagramId: true, measureId: true, name: true, storagePath: true, mimeType: true, size: true, createdAt: true },
    });
    return { project, version, analyses, iecLevels, evidence };
  }, { isolationLevel: 'RepeatableRead', timeout: 60_000 });

  const { diagrams, documents, threatLibrary, ...fields } = project;
  const stored = [...documents, ...evidence];
  if (stored.reduce((sum, { size }) => sum + size, 0) > maxProjectArchiveBytes) throw new ProjectTransferError('too-large');

  const files = new Map<string, Uint8Array>();
  const missingFiles: string[] = [];
  async function pack<T extends { name: string; storagePath: string }>(
    kind: 'documents' | 'evidence', rows: T[], resolve: (storagePath: string) => string,
  ) {
    const packed = [];
    for (const { storagePath, ...row } of rows) {
      const bytes = await fs.readFile(resolve(storagePath)).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (!bytes?.length) {
        missingFiles.push(row.name);
        continue;
      }
      const file = archiveFile(kind, packed.length, path.extname(storagePath).slice(1) || 'bin', bytes);
      files.set(file.path, bytes);
      packed.push({ ...row, ...file });
    }
    return packed;
  }
  const packedDocuments = await pack('documents', documents, resolveStoragePath);
  const packedEvidence = await pack('evidence', evidence, resolveEvidencePath);

  // Edits of the last seconds may still wait in Redis
  const pending = await readBufferedDiagramPatches(diagrams.map(({ id }) => id));
  const available = new Set(packedEvidence.map(({ id }) => id));
  const archive = buildProjectArchive({
    appVersion: packageJson.version,
    exportedAt: new Date().toISOString(),
    project: fields,
    versionLabel: version?.label ?? '',
    securityRequirements: version?.securityRequirements ?? [],
    diagrams: diagrams.map((diagram) => {
      const current = { ...diagram, ...pending.get(diagram.id) };
      return { ...current, nodes: Array.isArray(current.nodes) ? dropMissingEvidence(current.nodes as unknown as DiagramNode[], available) : current.nodes };
    }),
    documents: packedDocuments, evidence: packedEvidence, iecLevels, analyses, threatLibrary,
    sboms: version?.sboms ?? [], missingFiles,
  }, files);
  return { name: project.name, archive, missingFiles };
}

// ─── Import ──────────────────────────────────────────────────────────────────

const json = (value: unknown) => value as Prisma.InputJsonValue;

async function inBatches<T>(rows: readonly T[], write: (batch: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += batchSize) await write(rows.slice(i, i + batchSize));
}

/** Creates a new personal product of the user from an archive. Existing products are never changed. */
export async function importProject(bytes: Uint8Array, userId: string): Promise<ProjectImportResult> {
  const { manifest, files } = readProjectArchive(bytes);
  const projectId = randomUUID();
  const versionId = randomUUID();
  const ids = new Map([...manifest.diagrams, ...manifest.documents, ...manifest.evidence].map(({ id }) => [id, randomUUID()]));
  const newId = (id: string) => ids.get(id)!;

  const documents = manifest.documents.map((d) => ({ ...d, storagePath: `${projectId}/${newId(d.id)}.pdf` }));
  const evidence = manifest.evidence.map((e) => ({ ...e, storagePath: `${projectId}/${newId(e.id)}.${EVIDENCE_ALLOWED_MIMES[e.mimeType]}` }));
  const targets = [
    ...documents.map((d) => ({ from: d.path, to: resolveStoragePath(d.storagePath) })),
    ...evidence.map((e) => ({ from: e.path, to: resolveEvidencePath(e.storagePath) })),
  ];

  const sboms = manifest.sboms.map((sbom) => ({ ...sbom, id: randomUUID() }));
  const analyses = manifest.analyses.map((analysis) => ({ ...analysis, id: randomUUID() }));
  let name = manifest.project.name;
  let imported = false;
  try {
    for (const { from, to } of targets) {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.writeFile(to, files.get(from)!, { mode: 0o640, flag: 'wx' });
    }

    await prisma.$transaction(async (tx) => {
      const own = await tx.project.findMany({ where: { ownerId: userId }, select: { name: true } });
      name = availableProjectName(manifest.project.name, own.map((p) => p.name));
      const { operatingProfile, craChecklist, modelCheckDismissed, readiness, docData, sdlChecklist, ...fields } = manifest.project;
      await tx.project.create({
        data: {
          ...fields, id: projectId, name, ownerId: userId, teamId: null,
          operatingProfile: json(operatingProfile), craChecklist: json(craChecklist), modelCheckDismissed: json(modelCheckDismissed),
          readiness: json(readiness), docData: json(rewriteReferences(docData, ids)), sdlChecklist: json(sdlChecklist),
        },
      });
      await tx.projectVersion.create({
        data: {
          id: versionId, projectId, number: 1, label: manifest.versionLabel,
          securityRequirements: json(rewriteReferences(manifest.securityRequirements, ids)),
        },
      });
      for (const { id, nodes, edges, ...diagram } of manifest.diagrams) {
        await tx.diagram.create({
          data: { ...diagram, id: newId(id), projectId, nodes: json(rewriteReferences(nodes, ids)), edges: json(rewriteReferences(edges, ids)) },
        });
      }
      await tx.threatLibraryEntry.createMany({ data: manifest.threatLibrary.map((entry) => ({ ...entry, projectId })) });
      await tx.projectDocument.createMany({
        data: documents.map(({ id, name, size, createdAt, storagePath }) => ({ id: newId(id), projectId, name: sanitizeFilename(name), size, createdAt, storagePath })),
      });
      await inBatches(evidence, (batch) => tx.measureEvidence.createMany({
        data: batch.map(({ id, diagramId, measureId, name, mimeType, size, createdAt, storagePath }) => (
          { id: newId(id), projectId, diagramId: newId(diagramId), measureId, name: sanitizeFilename(name), mimeType, size, createdAt, storagePath })),
      }));
      await inBatches(manifest.iecLevels, (batch) => tx.iecLevelAssessment.createMany({
        // The assessor is an account of the other installation; only the name is kept.
        data: batch.map((level) => ({ ...level, projectId, versionId, diagramId: newId(level.diagramId), revision: randomUUID(), assessorId: '' })),
      }));
      for (const { components, ...sbom } of sboms) {
        await tx.projectSbom.create({ data: { ...sbom, projectId, versionId, componentCount: components.length } });
        await inBatches(components, (batch) => tx.projectSbomComponent.createMany({
          data: batch.map(({ hashes, ...component }) => ({ ...component, ...(hashes && { hashes: json(hashes) }), sbomId: sbom.id, versionId, projectId })),
        }));
      }
      // The advisory catalogue is shared by all products, so nothing about an advisory is taken from the file.
      // fetchedAt 0 makes the next lookup load the record.
      const advisories = [...new Set(analyses.map(({ vulnerabilityId }) => vulnerabilityId))];
      await inBatches(advisories, (batch) => tx.vulnerability.createMany({
        data: batch.map((id) => ({ id, osvId: id, cveId: id.startsWith('CVE-') ? id : null, fetchedAt: new Date(0) })), skipDuplicates: true,
      }));
      await inBatches(analyses, (batch) => tx.analysis.createMany({ data: batch.map(({ events: _events, ...analysis }) => ({ ...analysis, projectId })) }));
      await inBatches(analyses.flatMap(({ id, events }) => events.map((event) => ({ ...event, change: json(event.change), analysisId: id }))),
        (batch) => tx.analysisEvent.createMany({ data: batch }));
    }, { timeout: 120_000 });
    imported = true;
  } finally {
    if (!imported) {
      await Promise.all([resolveStoragePath(projectId), resolveEvidencePath(projectId)].map((dir) => fs.rm(dir, { recursive: true, force: true })
        .catch((error) => console.error('Project import cleanup failed', error))));
    }
  }

  // Looking up advisories can take minutes for a large SBOM; the periodic scan repeats it if this one fails.
  const purls = [...new Set(sboms.flatMap(({ components }) => components.map(({ purl }) => purl)).filter(isAnalysable))];
  void matchComponents(purls).then(() => writeSnapshots([versionId]))
    .catch((error) => console.error('[project-import] advisory lookup failed:', error instanceof Error ? error.message : error));

  return {
    projectId, name, missingFiles: manifest.missingFiles,
    diagramId: manifest.diagrams.length ? newId(manifest.diagrams[0].id) : null,
  };
}
