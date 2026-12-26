'use server';

import { assertProjectAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readFrozenDiagramSnapshots, readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { readRequirementEvidenceRecords } from '@/lib/requirementEvidence';
import { collectResidualReviewReport } from '@/lib/residualRiskReviews';
import { collectRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';

async function assertEvidenceAccess(projectId: string) {
  if (typeof projectId !== 'string' || !projectId || projectId.length > 200) throw new Error('Invalid product');
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
}

export async function listRiskEvidenceFiles(projectId: string) {
  await assertEvidenceAccess(projectId);
  return (await readRequirementEvidenceRecords(projectId, undefined, true)).map(({ id, name, diagramName }) => ({ id, name, diagramName }));
}

export async function getRiskEvidenceReport(projectId: string, versionId?: string) {
  await assertEvidenceAccess(projectId);
  if (versionId !== undefined && (typeof versionId !== 'string' || !versionId || versionId.length > 200)) {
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
  const snapshot = release?.complianceSnapshot;
  const manifest = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && snapshot.schemaVersion === 1
    ? snapshot.riskDecisionEvidenceIds : undefined;
  const retained = new Set(Array.isArray(manifest) ? manifest : []);
  const ids = [...new Set(decisions.flatMap(({ evidence }) => [...evidence.residual, ...evidence.acceptance]))];
  const files = await readRequirementEvidenceRecords(projectId, frozen ? ids.filter((id) => retained.has(id)) : ids, !frozen);
  const reviews = await collectResidualReviewReport(prisma, projectId, selected.id, diagrams, new Set(files.map(({ id }) => id)));
  if (!frozen && !await prisma.projectVersion.findUnique({
    where: { id: selected.id, projectId, status: 'active' }, select: { id: true },
  })) return { versions, report: null };

  return {
    versions,
    report: { version: selected, decisions, reviews, files: files.map(({ id, name }) => ({ id, name })) },
  };
}
