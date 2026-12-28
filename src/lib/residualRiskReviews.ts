import { createHash } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode, Risk } from '@/types';
import { presentMeasureReview } from './measureReviews';
import { isComponentNode } from '@/utils/diagramNodes';
import { isRating } from '@/utils/riskAssessment';
import { readRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
import { measureReviewStatus } from '@/utils/measureReview';

export const residualReviewSelect = {
  id: true, attempt: true, basis: true, requesterId: true, requesterName: true, requestedAt: true,
  decision: true, reviewerName: true, reviewerId: true, decidedAt: true, note: true,
} satisfies Prisma.ResidualRiskReviewSelect;

export function residualReviewBasis(risk: Risk, availableIds: ReadonlySet<string>) {
  const { residualRisk: assessment } = risk;
  const evidence = readRiskDecisionEvidence(risk).residual.sort();
  const missingEvidence = evidence.some((id) => !availableIds.has(id));
  const assessed = Boolean(assessment && isRating(assessment.likelihood) && isRating(assessment.impact) &&
    typeof assessment.rationale === 'string' && assessment.rationale.trim());
  const content = JSON.stringify([
    1, risk.threatId, risk.likelihood, risk.impact,
    assessment && [assessment.likelihood, assessment.impact, assessment.rationale, assessment.assessedAt,
      assessment.assessedByUserId ?? assessment.assessedBy],
    evidence.map((id) => [id, availableIds.has(id)]),
  ]);
  return { basis: createHash('sha256').update(content).digest('hex'), assessed, missingEvidence };
}

export function independentResidualReviewer(
  userId: string,
  requesterId: string,
  risk: Risk,
  actorIdentifiers?: readonly (string | null | undefined)[],
) {
  if (userId === requesterId || userId === risk.ownerUserId) return false;
  const assessedByUserId = risk.residualRisk?.assessedByUserId;
  if (assessedByUserId) return userId !== assessedByUserId;
  const assessedBy = risk.residualRisk?.assessedBy?.trim().toLowerCase();
  if (assessedBy && actorIdentifiers?.length) {
    if (actorIdentifiers.some((id) => typeof id === 'string' && id.trim().toLowerCase() === assessedBy)) {
      return false;
    }
  }
  return true;
}

export async function collectResidualReviewReport(
  db: Prisma.TransactionClient, projectId: string, versionId: string,
  diagrams: readonly { id: string; name: string; nodes: unknown }[], availableIds: ReadonlySet<string>,
) {
  const records = await db.residualRiskReview.findMany({
    where: { projectId, versionId }, distinct: ['diagramId', 'componentId', 'riskId'],
    orderBy: { attempt: 'desc' },
    select: { ...residualReviewSelect, diagramId: true, componentId: true, riskId: true },
  });
  const byKey = new Map(records.map((record) => [JSON.stringify([record.diagramId, record.componentId, record.riskId]), record]));
  return diagrams.flatMap((diagram) => {
    if (!Array.isArray(diagram.nodes)) return [];
    return (diagram.nodes as DiagramNode[]).flatMap((node) => isComponentNode(node) ? (node.data.risks ?? []).flatMap((risk) => {
      const record = byKey.get(JSON.stringify([diagram.id, node.id, risk.id]));
      if (!record) return [];
      return [{
        diagramId: diagram.id, diagramName: diagram.name, componentId: node.id, componentLabel: node.data.label, riskId: risk.id,
        riskName: node.data.threats?.find(({ id }) => id === risk.threatId)?.name ?? risk.id,
        status: measureReviewStatus(record, residualReviewBasis(risk, availableIds).basis),
        entry: presentMeasureReview(record),
      }];
    }) : []);
  });
}
