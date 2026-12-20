'use server';

import { assertProjectAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { readFrozenCiTestRuns } from '@/lib/ciTestStatus';
import { prisma } from '@/lib/db';
import { readReleaseBasis, readReleaseGate } from '@/lib/releaseCompliance';
import { readFrozenDiagramSnapshots } from '@/lib/releaseDiagrams';
import { readReleaseDocumentation } from '@/lib/releaseDocumentation';
import { measureEvidenceDownloadHref, measureEvidenceFiles } from '@/utils/measureEvidence';
import { collectMeasureEntries, measureWorkItems } from '@/utils/measureWorklist';
import { readSecurityRequirements, requirementCode } from '@/utils/productSecurityRequirements';
import { collectRequirementTests } from '@/utils/requirementVerification';
import { collectRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
import type { ArchiveOriginal } from '@/utils/releaseArchive';

type OriginalReference =
  | { kind: 'annexVII'; point: string; name: string }
  | { kind: 'requirement'; requirementId: string; name: string }
  | { kind: 'measure' | 'residual' | 'acceptance'; diagramId: string; componentId: string; itemId: string; name: string };

async function assertDossierAccess(projectId: string) {
  if (typeof projectId !== 'string' || !projectId || projectId.length > 200) throw new Error('Invalid product');
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
}

export async function listDossierReleases(projectId: string) {
  await assertDossierAccess(projectId);
  return prisma.projectVersion.findMany({
    where: { projectId, status: 'frozen' }, orderBy: { number: 'desc' }, select: { id: true, number: true, label: true },
  });
}

export async function getReleaseDossier(projectId: string, versionId: string) {
  if (typeof versionId !== 'string' || !versionId || versionId.length > 200) throw new Error('Invalid version');
  await assertDossierAccess(projectId);
  const version = await prisma.projectVersion.findUniqueOrThrow({
    where: { id: versionId, projectId, status: 'frozen' },
    select: { id: true, number: true, label: true, frozenAt: true, frozenByName: true, complianceSnapshot: true, securityRequirements: true, frozenCiTestRuns: true },
  });
  const [snapshots, sboms] = await Promise.all([
    readFrozenDiagramSnapshots(projectId, [versionId]),
    prisma.projectSbom.findMany({
      where: { versionId, projectId }, orderBy: [{ part: 'asc' }, { id: 'asc' }],
      select: {
        part: true, fileName: true, format: true, componentCount: true,
        components: {
          where: { versionId, projectId }, orderBy: [{ key: 'asc' }, { id: 'asc' }],
          select: { key: true, name: true, version: true, purl: true, type: true, cpe: true, supplier: true, licenses: true, hashes: true, direct: true },
        },
      },
    }),
  ]);
  const diagrams = snapshots.map(({ id, name, nameRecorded, nodes, edges, viewport }) => ({ id, name: nameRecorded ? name : null, nodes, edges, viewport }))
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id));
  const scopedDiagrams = diagrams.map((diagram) => ({ ...diagram, name: diagram.name ?? diagram.id }));
  const { complianceSnapshot, frozenCiTestRuns, securityRequirements, ...release } = version;
  const documentation = readReleaseDocumentation(complianceSnapshot);
  const requirements = readSecurityRequirements(securityRequirements);
  const ciRuns = readFrozenCiTestRuns(frozenCiTestRuns);
  const tests = collectRequirementTests(scopedDiagrams, ciRuns);
  const measures = collectMeasureEntries(scopedDiagrams);
  const riskDecisions = collectRiskDecisionEvidence(scopedDiagrams);
  const retainedRisks = complianceSnapshot && typeof complianceSnapshot === 'object' && !Array.isArray(complianceSnapshot) &&
    complianceSnapshot.schemaVersion === 1 && Array.isArray(complianceSnapshot.riskDecisionEvidenceIds)
    ? new Set(complianceSnapshot.riskDecisionEvidenceIds) : new Set();
  const fileIds = [...new Set([
    ...measures.flatMap(({ measure }) => measure.evidenceFiles?.map(({ id }) => id) ?? []),
    ...requirements.flatMap(({ evidenceIds }) => evidenceIds ?? []),
    ...riskDecisions.flatMap(({ evidence }) => [...evidence.residual, ...evidence.acceptance]).filter((id) => retainedRisks.has(id)),
  ])];
  const records = fileIds.length ? await prisma.measureEvidence.findMany({
    where: { id: { in: fileIds }, projectId, diagram: { projectId } },
    select: { id: true, name: true, size: true, diagramId: true, measureId: true, removedAt: true },
  }) : [];
  const byId = new Map(records.map((record) => [record.id, record]));
  const originals = new Map<string, ArchiveOriginal<OriginalReference>>();
  function addOriginal(source: 'document' | 'evidence', id: string, file: { name: string; size: number | null } | undefined, reference: OriginalReference) {
    const key = JSON.stringify([source, id, !!file]);
    const href = source === 'document'
      ? `/api/documents/${encodeURIComponent(id)}?download=1&version=${encodeURIComponent(versionId)}`
      : measureEvidenceDownloadHref(projectId, id, versionId);
    const entry = originals.get(key) ?? { id, file: file ? { name: file.name, size: file.size, href } : null, references: [] };
    entry.references.push(reference);
    originals.set(key, entry);
  }
  const documentsById = new Map(documentation?.originals.map((file) => [file.id, file]));
  for (const [point, entry] of Object.entries(documentation?.data.annexVII ?? {})) {
    if (!entry.documentId) continue;
    addOriginal('document', entry.documentId, documentsById.get(entry.documentId), { kind: 'annexVII', point, name: entry.documentName ?? entry.documentId });
  }
  for (const { location: { diagramId, componentId }, measure } of measures) {
    for (const file of measureEvidenceFiles(measure, diagramId, byId, true)) {
      addOriginal('evidence', file.id, file.available ? file : undefined, { kind: 'measure', diagramId, componentId, itemId: measure.id, name: measure.title });
    }
  }
  for (const requirement of requirements) {
    for (const id of requirement.evidenceIds ?? []) {
      addOriginal('evidence', id, byId.get(id), { kind: 'requirement', requirementId: requirement.id, name: requirementCode(requirement.number) });
    }
  }
  for (const { diagramId, componentId, riskId, riskName, evidence } of riskDecisions) {
    for (const kind of ['residual', 'acceptance'] as const) {
      for (const id of evidence[kind]) {
        addOriginal('evidence', id, retainedRisks.has(id) ? byId.get(id) : undefined, { kind, diagramId, componentId, itemId: riskId, name: riskName });
      }
    }
  }
  return {
    projectId, release, documentation, diagrams, requirements, tests, sboms, ciRuns,
    measures: measureWorkItems(measures, ciRuns),
    releaseBasis: readReleaseBasis(complianceSnapshot), releaseGate: readReleaseGate(complianceSnapshot), originals: [...originals.values()],
  };
}
