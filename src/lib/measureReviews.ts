import { createHash } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import type { Measure, SecurityTest } from '@/types';
import type { MeasureEvidenceFile } from '@/utils/measureEvidence';
import { readMeasurePlanning } from '@/utils/measurePlanning';
import { measureReviewDecision, type MeasureReviewEntry } from '@/utils/measureReview';
import type { VerificationStatus, VerificationTest } from '@/utils/measureVerification';

export const measureReviewOrder = { attempt: 'desc' } as const;
export const measureReviewPageSize = 10;
export const measureReviewSelect = {
  id: true, attempt: true, basis: true, requesterId: true, requesterName: true, requestedAt: true,
  decision: true, reviewerName: true, decidedAt: true, note: true,
} satisfies Prisma.MeasureReviewSelect;

export function presentMeasureReview(record: Prisma.MeasureReviewGetPayload<{ select: typeof measureReviewSelect }>): MeasureReviewEntry {
  return {
    id: record.id, attempt: record.attempt, requesterName: record.requesterName, requestedAt: record.requestedAt.toISOString(),
    decision: measureReviewDecision(record.decision), reviewerName: record.reviewerName,
    decidedAt: record.decidedAt?.toISOString() ?? null, note: record.note,
  };
}

function reviewableLink(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function measureReviewBasis(
  measure: Measure,
  tests: SecurityTest[],
  verification: VerificationStatus,
  results: VerificationTest[],
  files: MeasureEvidenceFile[],
) {
  const plan = readMeasurePlanning(measure);
  const evidenceLink = reviewableLink(measure.evidenceLink);
  const testSpecs = new Map(tests.map((test) => [test.id, test]));
  const testsById = [...results].sort((a, b) => a.id.localeCompare(b.id));
  const proofs = [...files].sort((a, b) => a.id.localeCompare(b.id));
  const ready = plan.status === 'mitigated' && !plan.riskAccepted && (verification === 'verified' ||
    (verification === 'unlinked' && (evidenceLink !== null || proofs.some(({ available }) => available))));
  const content = JSON.stringify([
    1, measure.title, measure.description, measure.riskId, plan.status, plan.riskAccepted, plan.ownerUserId, plan.owner, plan.deputy?.userId,
    [...new Set(measure.securityRequirementIds)].sort(), evidenceLink, verification,
    testsById.map(({ id, status, title, requirementId, ciSource }) => {
      const spec = testSpecs.get(id);
      return [id, status, title, requirementId, ciSource, spec?.targetComponent, spec?.precondition, spec?.testSteps, spec?.expectedResult];
    }),
    proofs.map(({ id, available }) => [id, available]),
  ]);
  return { basis: createHash('sha256').update(content).digest('hex'), evidenceLink, ready, plan };
}
