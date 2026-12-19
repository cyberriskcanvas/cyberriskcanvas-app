import type { Risk, RiskLevel } from '@/types';

export const riskRatings = [1, 2, 3, 4, 5] as const;
export const riskStatuses = ['open', 'in-progress', 'mitigated'] as const;
export const maxResidualRationaleLength = 2000;

export type RiskTarget = { diagramId: string; componentId: string; riskId: string };
export type RiskAssessmentTarget = Omit<RiskTarget, 'diagramId'> & { versionId: string };

function isTargetId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}

export function readRiskAssessmentTarget(componentId: unknown, riskId: unknown, versionId: unknown): RiskAssessmentTarget | null {
  if (!isTargetId(componentId) || !isTargetId(riskId) || !isTargetId(versionId)) return null;
  return { componentId, riskId, versionId };
}

export function riskAssessmentHref({ diagramId, componentId, riskId }: RiskTarget, versionId: string) {
  const query = new URLSearchParams({ tab: 'assessment', component: componentId, risk: riskId, version: versionId });
  return `/diagram/${encodeURIComponent(diagramId)}?${query}`;
}

export type RiskEdit = Pick<Risk, 'likelihood' | 'impact' | 'status'> & {
  residualRisk: Pick<NonNullable<Risk['residualRisk']>, 'likelihood' | 'impact' | 'rationale'> | null;
};

export function calcRiskLevel(likelihood: number, impact: number): RiskLevel {
  const score = likelihood * impact;
  if (score >= 20) return 'critical';
  if (score >= 12) return 'high';
  if (score >= 6) return 'medium';
  if (score >= 2) return 'low';
  return 'negligible';
}

function isRating(value: unknown): value is Risk['likelihood'] {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function parseRiskEdit(value: unknown): RiskEdit | null {
  if (typeof value !== 'object' || value === null) return null;
  const { likelihood, impact, status, residualRisk } = value as Record<string, unknown>;
  if (!isRating(likelihood) || !isRating(impact)) return null;
  if (status !== 'open' && status !== 'in-progress' && status !== 'mitigated') return null;
  if (residualRisk === null) return { likelihood, impact, status, residualRisk };
  if (typeof residualRisk !== 'object' || residualRisk === null) return null;
  const { likelihood: residualLikelihood, impact: residualImpact, rationale } = residualRisk as Record<string, unknown>;
  if (!isRating(residualLikelihood) || !isRating(residualImpact)) return null;
  if (typeof rationale !== 'string' || !rationale.trim() || rationale.length > maxResidualRationaleLength) return null;
  return { likelihood, impact, status, residualRisk: { likelihood: residualLikelihood, impact: residualImpact, rationale: rationale.trim() } };
}

export function riskEditValues(risk: Risk): RiskEdit {
  const { likelihood, impact, status, residualRisk } = risk;
  return {
    likelihood, impact, status,
    residualRisk: residualRisk
      ? { likelihood: residualRisk.likelihood, impact: residualRisk.impact, rationale: residualRisk.rationale }
      : null,
  };
}

export function applyRiskEdit(risk: Risk, edit: RiskEdit, assessor: { assessedBy: string; assessedAt: string }): Risk {
  const previous = riskEditValues(risk);
  const residualChanged = JSON.stringify(previous.residualRisk) !== JSON.stringify(edit.residualRisk);
  const updated = {
    ...risk,
    likelihood: edit.likelihood,
    impact: edit.impact,
    level: calcRiskLevel(edit.likelihood, edit.impact),
    status: edit.status,
  };
  if (residualChanged) {
    if (edit.residualRisk) updated.residualRisk = { ...edit.residualRisk, ...assessor };
    else delete updated.residualRisk;
  }
  // An acceptance applies to the assessment on which the decision was made.
  if (previous.likelihood !== edit.likelihood || previous.impact !== edit.impact || residualChanged) {
    delete updated.acceptedBy;
    delete updated.acceptedByProfile;
    delete updated.acceptanceDate;
    delete updated.acceptanceReason;
  }
  return updated;
}
