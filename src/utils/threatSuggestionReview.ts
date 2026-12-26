import type { DiagramNode, NodeData, Risk, Threat, ThreatSuggestionReview } from '@/types';
import { calcRiskLevel, isRating } from './riskAssessment';

export const maxThreatRejectionReasonLength = 1000;

type ThreatReviewRequest =
  | { action: 'confirm' | 'restore'; expectedRevision: number }
  | { action: 'reject'; expectedRevision: number; reason: string }
  | ({ action: 'assess'; expectedRevision: number } & Pick<Risk, 'likelihood' | 'impact'>);

export function parseThreatReviewRequest(input: unknown): ThreatReviewRequest | null {
  if (!input || typeof input !== 'object') return null;
  const { action, expectedRevision, reason, likelihood, impact } = input as Record<string, unknown>;
  if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return null;
  if (action === 'confirm' || action === 'restore') return { action, expectedRevision };
  if (action === 'reject' && typeof reason === 'string' && reason.trim() && reason.length <= maxThreatRejectionReasonLength) {
    return { action, expectedRevision, reason: reason.trim() };
  }
  if (action === 'assess' && isRating(likelihood) && isRating(impact)) return { action, expectedRevision, likelihood, impact };
  return null;
}

export type ThreatReviewChange = { review: ThreatSuggestionReview; threat: Threat | null; risk?: Risk };
export type ThreatReviewResult = { status: 'saved'; change: ThreatReviewChange }
  | { status: 'invalid' | 'missing' | 'conflict' | 'has-risk' };

export function evaluateThreatReview(
  data: NodeData,
  threatId: string,
  request: ThreatReviewRequest,
  reviewer: { reviewedBy: string; reviewedAt: string },
  newRiskId: () => string,
): ThreatReviewResult {
  const previous = data.threatSuggestionReviews?.find(({ threat }) => threat.id === threatId);
  if ((previous?.revision ?? 0) !== request.expectedRevision) return { status: 'conflict' };
  const active = data.threats?.find(({ id }) => id === threatId);
  const threat = request.action === 'restore' && previous?.action === 'reject' ? previous.threat : active;
  if (!threat) return { status: 'missing' };

  const { action } = request;
  if (action === 'restore' && (active || previous?.action !== 'reject')) return { status: 'conflict' };
  if ((action === 'confirm' || action === 'reject') && !threat.draft) return { status: 'conflict' };
  if (action === 'assess' && threat.draft) return { status: 'conflict' };
  if ((action === 'reject' || action === 'assess') && data.risks?.some((risk) => risk.threatId === threatId)) {
    return { status: 'has-risk' };
  }

  const risk: Risk | undefined = request.action === 'assess' ? {
    id: newRiskId(), threatId, likelihood: request.likelihood, impact: request.impact,
    level: calcRiskLevel(request.likelihood, request.impact), status: 'open',
  } : undefined;
  const review: ThreatSuggestionReview = {
    threat, action, revision: request.expectedRevision + 1, ...reviewer,
    rejection: request.action === 'reject' ? { reason: request.reason, ...reviewer } : previous?.rejection,
    ...(risk && { riskId: risk.id }),
  };
  const updatedThreat = action === 'reject' ? null : { ...threat, draft: action === 'restore' };
  return { status: 'saved', change: { review, threat: updatedThreat, risk } };
}

export function applyThreatReview(data: NodeData, { review, threat, risk }: ThreatReviewChange): NodeData {
  const reviews = data.threatSuggestionReviews ?? [];
  const id = review.threat.id;
  if (reviews.some((entry) => entry.threat.id === id && entry.revision >= review.revision)) return data;

  const threats = data.threats ?? [];
  const updated = threat
    ? threats.some((item) => item.id === id) ? threats.map((item) => item.id === id ? threat : item) : [...threats, threat]
    : threats.filter((item) => item.id !== id);
  const risks = data.risks ?? [];
  return {
    ...data,
    threats: updated,
    threatSuggestionReviews: [...reviews.filter((entry) => entry.threat.id !== id), review],
    ...(risk && !risks.some((entry) => entry.id === risk.id) && { risks: [...risks, risk] }),
  };
}

/** Older canvas saves and collaboration events can arrive after a scoped review. */
export function preserveThreatReviews(incoming: DiagramNode[], current: DiagramNode[]): DiagramNode[] {
  const known = new Map(current.map((node) => [node.id, node.data]));
  return incoming.map((node) => {
    const saved = known.get(node.id);
    if (!saved?.threatSuggestionReviews?.length) return node;
    const data = saved.threatSuggestionReviews.reduce((value, review) => applyThreatReview(value, {
      review,
      threat: saved.threats?.find(({ id }) => id === review.threat.id) ?? null,
      risk: review.riskId ? saved.risks?.find(({ id }) => id === review.riskId) : undefined,
    }), node.data);
    return data === node.data ? node : { ...node, data };
  });
}
