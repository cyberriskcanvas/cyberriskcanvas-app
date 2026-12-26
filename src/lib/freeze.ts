import type { Prisma } from '@/generated/prisma/client';
import { readReleaseDiagrams, type ReleaseDiagrams } from './releaseDiagrams';
import { readCiTestRuns } from './ciTestRuns';
import { withProjectReleaseLock } from './releaseLock';
import { readReleaseEvidence } from './releasedEvidence';
import { collectMeasureEntries, hasLinkedCiTests } from '@/utils/measureWorklist';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { collectRequirementTests, requirementTestKey } from '@/utils/requirementVerification';
import { readProductCompliance } from './releaseComplianceStore';
import type { ReleaseComplianceSnapshot } from './releaseCompliance';
import type { CiLatest } from './ciTestStatus';

export class ActiveVersionChanged extends Error {
  constructor() {
    super('The active version changed. Reload the product and try again.');
  }
}

export interface FreezeActiveVersionOptions {
  projectId: string;
  label: string;
  frozenByName: string;
  userId?: string | null;
  expectedVersionId?: string;
  releaseDiagrams?: ReleaseDiagrams;
  complianceSnapshot?: ReleaseComplianceSnapshot;
  releaseGate?: Prisma.InputJsonObject;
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
  const complianceSnapshot = { ...compliance, ...(opts.releaseGate && { releaseGate: opts.releaseGate }) };
  const [frozen] = await tx.projectVersion.updateManyAndReturn({
    where: { id: active.id, status: 'active' },
    data: { status: 'frozen', label, frozenAt: new Date(), frozenByName, complianceSnapshot: complianceSnapshot as object },
    select: { securityRequirements: true },
  });
  if (!frozen) throw new ActiveVersionChanged();
  const requirements = readSecurityRequirements(frozen.securityRequirements);
  const requirementTestKeys = new Set(requirements.flatMap((entry) => (entry.testLinks ?? []).map(requirementTestKey)));
  const usesRequirementCi = requirementTestKeys.size > 0 && collectRequirementTests(diagrams, null)
    .some((test) => test.status === 'unknown' && requirementTestKeys.has(requirementTestKey(test)));
  const frozenCiTestRuns = hasLinkedCiTests(entries) || usesRequirementCi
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
  await tx.projectVersion.update({
    where: { id: active.id }, data: { frozenCiTestRuns, securityRequirements: frozenRequirements },
  });
  const snapshots = await readReleaseEvidence(tx, projectId, diagrams, fileIds);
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
  return { frozenVersionId: active.id, frozenNumber: active.number, nextVersion: next };
}

/** Freezes the active version (snapshot of all diagrams) and opens the next one. */
export async function freezeActiveVersion(opts: FreezeActiveVersionOptions) {
  return withProjectReleaseLock(opts.projectId, (tx) => freezeActiveVersionInTx(tx, opts));
}
