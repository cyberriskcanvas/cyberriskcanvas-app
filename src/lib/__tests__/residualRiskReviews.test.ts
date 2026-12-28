import { expect, it } from 'vitest';
import type { Risk } from '@/types';
import { independentResidualReviewer, residualReviewBasis } from '../residualRiskReviews';
import { measureReviewStatus } from '@/utils/measureReview';

const risk: Risk = {
  id: 'risk', threatId: 'threat', level: 'high', likelihood: 3, impact: 4, status: 'open', ownerUserId: 'owner',
  residualRisk: { likelihood: 1, impact: 4, rationale: 'Validated access control.', assessedBy: 'Analyst', assessedByUserId: 'analyst',
    assessedAt: '2026-12-01T10:00:00.000Z' },
  decisionEvidence: { residual: ['a', 'b'], acceptance: [], revision: 1 },
};

it('binds a decision to the exact assessment and availability of residual evidence', () => {
  const available = new Set(['a', 'b']);
  const context = residualReviewBasis(risk, available);
  const review = { basis: context.basis, decision: 'approved' };
  expect(context.assessed).toBe(true);
  expect(context.missingEvidence).toBe(false);
  expect(measureReviewStatus(review, residualReviewBasis({ ...risk, reviewDueOn: '2027-01-03' }, available).basis)).toBe('approved');
  expect(measureReviewStatus(review, residualReviewBasis({ ...risk, likelihood: 4 }, available).basis)).toBe('stale');
  expect(measureReviewStatus(review, residualReviewBasis(risk, new Set(['b'])).basis)).toBe('stale');
  expect(residualReviewBasis({ ...risk, residualRisk: undefined }, available).assessed).toBe(false);
});

it('requires a reviewer distinct from the requester, assigned owner and recorded assessor', () => {
  for (const id of ['requester', 'owner', 'analyst']) expect(independentResidualReviewer(id, 'requester', risk)).toBe(false);
  expect(independentResidualReviewer('lead', 'requester', risk)).toBe(true);
});
