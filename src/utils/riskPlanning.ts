import type { Risk } from '@/types';
import { isDateKey } from './measurePlanning';

export type RiskPlanning = {
  ownerUserId: string | null;
  acceptanceExpiresOn: string | null;
  reviewDueOn: string | null;
};

export function parseRiskPlanning(value: unknown): RiskPlanning | null {
  if (!value || typeof value !== 'object') return null;
  const { ownerUserId, acceptanceExpiresOn, reviewDueOn } = value as Record<string, unknown>;
  if (ownerUserId !== null && (typeof ownerUserId !== 'string' || !ownerUserId || ownerUserId.length > 200)) return null;
  if (acceptanceExpiresOn !== null && !isDateKey(acceptanceExpiresOn)) return null;
  if (reviewDueOn !== null && !isDateKey(reviewDueOn)) return null;
  return { ownerUserId, acceptanceExpiresOn, reviewDueOn };
}

export function hasRiskAcceptance(risk: Risk): boolean {
  return Boolean(risk.acceptedBy || risk.acceptedByProfile);
}

export function readRiskPlanning(risk: Risk): RiskPlanning {
  return {
    ownerUserId: risk.ownerUserId || null,
    acceptanceExpiresOn: hasRiskAcceptance(risk) && isDateKey(risk.acceptanceExpiresOn) ? risk.acceptanceExpiresOn : null,
    reviewDueOn: isDateKey(risk.reviewDueOn) ? risk.reviewDueOn : null,
  };
}

export function riskPlanningDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function riskAcceptanceState(risk: Risk, today = riskPlanningDate()) {
  if (!hasRiskAcceptance(risk)) return 'none';
  return isDateKey(risk.acceptanceExpiresOn) && risk.acceptanceExpiresOn < today ? 'expired' : 'accepted';
}

export function isRiskReviewDue(risk: Risk, today = riskPlanningDate()): boolean {
  return (isDateKey(risk.reviewDueOn) && risk.reviewDueOn <= today) || riskAcceptanceState(risk, today) === 'expired';
}

export function clearRiskAcceptance(risk: Risk): Risk {
  const updated = { ...risk };
  delete updated.acceptedBy;
  delete updated.acceptedByProfile;
  delete updated.acceptanceDate;
  delete updated.acceptanceReason;
  delete updated.acceptanceExpiresOn;
  if (risk.decisionEvidence?.acceptance?.length) {
    updated.decisionEvidence = {
      ...risk.decisionEvidence, acceptance: [], revision: risk.decisionEvidence.revision + 1,
    };
  }
  return updated;
}
