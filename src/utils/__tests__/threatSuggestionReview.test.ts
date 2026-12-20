import { describe, expect, it } from 'vitest';
import type { DiagramNode, NodeData, Threat } from '@/types';
import { applyThreatReview, evaluateThreatReview, parseThreatReviewRequest, preserveThreatReviews } from '../threatSuggestionReview';

const threat: Threat = { id: 'login', name: 'Incorrect access decision', stride: 'S', draft: true };
const data: NodeData = { label: 'API', threats: [threat] };
const reviewer = { reviewedBy: 'Reviewer', reviewedAt: '2026-12-20T08:00:00.000Z' };
const riskId = () => 'new-risk';
const node = (data: NodeData): DiagramNode => ({ id: 'api', type: 'software', position: { x: 0, y: 0 }, data });

describe('threat suggestion review', () => {
  it('requires a rejection reason and valid ratings', () => {
    expect(parseThreatReviewRequest({ action: 'reject', expectedRevision: 0, reason: '  ' })).toBeNull();
    expect(parseThreatReviewRequest({ action: 'assess', expectedRevision: 1, likelihood: 6, impact: 1 })).toBeNull();
    expect(parseThreatReviewRequest({ action: 'reject', expectedRevision: 0, reason: '  Unused interface  ' }))
      .toEqual({ action: 'reject', expectedRevision: 0, reason: 'Unused interface' });
  });

  it('retains the rejection when reopened and ignores an older decision', () => {
    const decline = evaluateThreatReview(data, threat.id, {
      action: 'reject', expectedRevision: 0, reason: 'Unused interface',
    }, reviewer, riskId);
    if (decline.status !== 'saved') throw new Error(decline.status);
    const rejected = applyThreatReview(data, decline.change);
    expect(rejected.threats).toEqual([]);
    expect(rejected.threatSuggestionReviews?.[0].rejection).toEqual({ reason: 'Unused interface', ...reviewer });
    expect(evaluateThreatReview(rejected, threat.id, { action: 'confirm', expectedRevision: 0 }, reviewer, riskId))
      .toEqual({ status: 'conflict' });

    const reopen = evaluateThreatReview(rejected, threat.id, { action: 'restore', expectedRevision: 1 }, reviewer, riskId);
    if (reopen.status !== 'saved') throw new Error(reopen.status);
    const restored = applyThreatReview(rejected, reopen.change);
    expect(restored.threats).toEqual([threat]);
    expect(restored.threatSuggestionReviews?.[0].rejection?.reason).toBe('Unused interface');
    expect(applyThreatReview(restored, decline.change)).toBe(restored);
    expect(preserveThreatReviews([node({ ...data, label: 'Edited label' })], [node(rejected)])[0].data)
      .toMatchObject({ label: 'Edited label', threats: [], threatSuggestionReviews: rejected.threatSuggestionReviews });
  });

  it('keeps the initial assessment through stale canvas saves and prevents duplicates', () => {
    const confirm = evaluateThreatReview(data, threat.id, { action: 'confirm', expectedRevision: 0 }, reviewer, riskId);
    if (confirm.status !== 'saved') throw new Error(confirm.status);
    const confirmed = applyThreatReview(data, confirm.change);
    const request = { action: 'assess', expectedRevision: 1, likelihood: 4, impact: 5 } as const;
    const assessment = evaluateThreatReview(confirmed, threat.id, request, reviewer, riskId);
    if (assessment.status !== 'saved') throw new Error(assessment.status);
    const assessed = applyThreatReview(confirmed, assessment.change);
    expect(assessed.risks).toEqual([{ id: riskId(), threatId: threat.id, level: 'critical', status: 'open', likelihood: 4, impact: 5 }]);
    expect(evaluateThreatReview(assessed, threat.id, request, reviewer, riskId)).toEqual({ status: 'conflict' });
    expect(evaluateThreatReview(assessed, threat.id, { ...request, expectedRevision: 2 }, reviewer, riskId))
      .toEqual({ status: 'has-risk' });
    expect(preserveThreatReviews([node(confirmed)], [node(assessed)])[0].data).toEqual(assessed);
    expect(evaluateThreatReview({ ...data, risks: assessed.risks }, threat.id, {
      action: 'reject', expectedRevision: 0, reason: 'Would orphan an existing assessment',
    }, reviewer, riskId)).toEqual({ status: 'has-risk' });
  });
});
