import type { Prisma } from '@/generated/prisma/client';
import { freezeIecSecurityLevels } from './iecSecurityLevels';
import { readReleaseDiagrams, type ReleaseDiagrams } from './releaseDiagrams';
import { readCiTestRuns } from './ciTestRuns';
import { withProjectReleaseLock } from './releaseLock';
import { readReleaseEvidence } from './releasedEvidence';
import { collectMeasureEntries, hasLinkedCiTests } from '@/utils/measureWorklist';
import { measureTargetKey } from '@/utils/measurePlanning';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { collectRequirementTests } from '@/utils/requirementVerification';
import { riskAssessmentMethod } from '@/utils/riskAssessment';
import { readProductCompliance } from './releaseComplianceStore';
import type { ReleaseComplianceSnapshot } from './releaseCompliance';
import { recordReleaseImpact } from './releaseImpactStore';
import { captureReleaseDocumentation } from './releaseDocumentation';
import type { CiLatest } from './ciTestStatus';

export class ActiveVersionChanged extends Error {
  constructor() {
    super('The active version changed. Reload the product and try again.');
  }
}

interface FreezeActiveVersionOptions {
  projectId: string;
  label: string;
  frozenByName: string;
  userId?: string | null;
  expectedVersionId?: string;
  releaseDiagrams?: ReleaseDiagrams;
  complianceSnapshot?: ReleaseComplianceSnapshot;
  releaseGate?: Prisma.InputJsonObject;
  releaseGateDetails?: Prisma.InputJsonObject;
  ciTestRuns?: CiLatest[];
}

export async function freezeActiveVersionInTx(tx: Prisma.TransactionClient, opts: FreezeActiveVersionOptions) {
  const { projectId } = opts;
  const label = opts.label.trim();
  const frozenByName = opts.frozenByName.trim();
  const active = await tx.projectVersion.findFirst({ where: { projectId, status: 'active' }, orderBy: { number: 'desc' } });
  if (opts.expectedVersionId && active?.id !== opts.expectedVersionId) throw new ActiveVersionChanged();
  if (!active) throw new Error('No active version found for this project.');

  const diagrams = opts.releaseDiagrams ?? await readReleaseDiagrams(projectId, tx);
  const entries = collectMeasureEntries(diagrams);
  const fileIds = [...new Set(entries.flatMap(({ measure }) => (measure.evidenceFiles ?? []).map(({ id }) => id)))];
  const compliance = opts.complianceSnapshot ?? await readProductCompliance(projectId, tx);
  const craDossier = await captureReleaseDocumentation(tx, projectId, label || `v${active.number}`);
  const complianceSnapshot = {
    ...compliance, riskAssessmentMethod, craDossier,
    ...(opts.releaseGate && { releaseGate: opts.releaseGate }),
    ...(opts.releaseGateDetails && { releaseGateDetails: opts.releaseGateDetails }),
  };
  const [frozen] = await tx.projectVersion.updateManyAndReturn({
    where: { id: active.id, status: 'active' },
    data: { status: 'frozen', label, frozenAt: new Date(), frozenByName },
    select: { securityRequirements: true },
  });
  if (!frozen) throw new ActiveVersionChanged();
  const requirements = readSecurityRequirements(frozen.securityRequirements);
  const usesCiTests = collectRequirementTests(diagrams, null).some((test) => test.status === 'unknown');
  const frozenCiTestRuns = hasLinkedCiTests(entries) || usesCiTests
    ? opts.ciTestRuns ?? await readCiTestRuns(projectId, active.id, tx)
    : [];
  const requirementFileIds = [...new Set(requirements.flatMap((entry) => entry.evidenceIds ?? []))];
  const availableFiles = requirementFileIds.length ? await tx.measureEvidence.findMany({
    where: { id: { in: requirementFileIds }, projectId, diagram: { projectId }, removedAt: null }, select: { id: true },
  }) : [];
  const availableIds = new Set(availableFiles.map(({ id }) => id));
  // Retention must only grant files that were still attached when this version was frozen.
  const frozenRequirements = availableIds.size === requirementFileIds.length ? undefined : requirements.map((entry) => ({
    ...entry, ...(entry.evidenceIds && { evidenceIds: entry.evidenceIds.filter((id) => availableIds.has(id)) }),
  }));
  const { snapshots, riskDecisionEvidenceIds } = await readReleaseEvidence(tx, projectId, diagrams, fileIds);
  await tx.projectVersion.update({
    where: { id: active.id },
    data: {
      frozenCiTestRuns, securityRequirements: frozenRequirements,
      complianceSnapshot: {
        ...complianceSnapshot, ...(riskDecisionEvidenceIds.length > 0 && { riskDecisionEvidenceIds }),
      } as object,
    },
  });
  if (snapshots.length) {
    await tx.diagramVersion.createMany({
      data: snapshots.map((d) => ({
        diagramId: d.id,
        diagramName: d.name,
        projectVersionId: active.id,
        userId: opts.userId ?? null,
        nodes: d.nodes as object,
        edges: d.edges as object,
        viewport: d.viewport as object,
        message: `Version ${active.number}: ${label} - ${frozenByName}`,
      })),
    });
  }
  await recordReleaseImpact(tx, active, snapshots, frozenRequirements ?? requirements, frozenCiTestRuns, compliance.operatingProfile);
  const next = await tx.projectVersion.create({
    data: {
      projectId,
      number: active.number + 1,
      label: '',
      status: 'active',
      // Carry forward the exact cleaned requirements so the new working copy matches the release.
      securityRequirements: (frozenRequirements ?? frozen.securityRequirements) as object,
    },
  });
  if (entries.length) {
    const releasedMeasures = new Set(entries.map(({ location, measure }) => measureTargetKey({ ...location, measureId: measure.id })));
    const links = await tx.measureJiraLink.findMany({
      where: { projectId, versionId: active.id },
      select: { projectId: true, diagramId: true, componentId: true, measureId: true, jiraOrigin: true, issueKey: true, issueStatus: true, syncedAt: true },
    });
    const carriedLinks = links.filter((link) => releasedMeasures.has(measureTargetKey(link)));
    if (carriedLinks.length) await tx.measureJiraLink.createMany({ data: carriedLinks.map((link) => ({ ...link, versionId: next.id })) });
  }
  await freezeIecSecurityLevels(tx, projectId, active.id, next.id, snapshots, frozenCiTestRuns);
  return { frozenVersionId: active.id, frozenNumber: active.number, nextVersion: next };
}

/** Freezes the active version (snapshot of all diagrams) and opens the next one. */
export async function freezeActiveVersion(opts: FreezeActiveVersionOptions) {
  return withProjectReleaseLock(opts.projectId, (tx) => freezeActiveVersionInTx(tx, opts));
}
