'use server';

import { assertProjectAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readRiskDecisionEvidenceIds } from '@/lib/releaseCompliance';
import { isVersionActive, readFrozenDiagramSnapshots, readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { readRequirementEvidenceRecords } from '@/lib/requirementEvidence';
import { collectResidualReviewReport } from '@/lib/residualRiskReviews';
import { collectRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
import { isRecordId } from '@/utils/validation';

async function assertEvidenceAccess(projectId: string) {
  if (!isRecordId(projectId)) throw new Error('Invalid product');
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
}

export async function listRiskEvidenceFiles(projectId: string) {
  await assertEvidenceAccess(projectId);
  return (await readRequirementEvidenceRecords(projectId, undefined, true)).map(({ id, name, diagramName }) => ({ id, name, diagramName }));
}

export async function getRiskEvidenceReport(projectId: string, versionId?: string) {
  await assertEvidenceAccess(projectId);
  if (versionId !== undefined && !isRecordId(versionId)) {
    throw new Error('Invalid version');
  }
  const versions = await prisma.projectVersion.findMany({
    where: { projectId, status: { in: ['active', 'frozen'] } },
    select: { id: true, number: true, label: true, status: true },
    orderBy: { number: 'desc' },
  });
  const selected = versionId
    ? versions.find(({ id, status }) => id === versionId && status === 'frozen')
    : versions.find(({ status }) => status === 'active');
  if (!selected) return { versions, report: null };
  const frozen = selected.status === 'frozen';
  const [diagrams, release] = await Promise.all([
    frozen ? readFrozenDiagramSnapshots(projectId, [selected.id]) : readMeasureDiagrams([projectId]),
    frozen ? prisma.projectVersion.findUnique({
      where: { id: selected.id, projectId, status: 'frozen' }, select: { complianceSnapshot: true },
    }) : null,
  ]);
  const decisions = collectRiskDecisionEvidence(
    diagrams.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  );
  const retained = readRiskDecisionEvidenceIds(release?.complianceSnapshot);
  const ids = [...new Set(decisions.flatMap(({ evidence }) => [...evidence.residual, ...evidence.acceptance]))];
  const files = await readRequirementEvidenceRecords(projectId, frozen ? ids.filter((id) => retained.has(id)) : ids, !frozen);
  const reviews = await collectResidualReviewReport(prisma, projectId, selected.id, diagrams, new Set(files.map(({ id }) => id)));
  if (!frozen && !await isVersionActive(projectId, selected.id)) return { versions, report: null };

  return {
    versions,
    report: { version: selected, decisions, reviews, files: files.map(({ id, name }) => ({ id, name })) },
  };
}
