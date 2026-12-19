import type { DiagramNode, Risk, RiskLevel } from '@/types';
import { clearRiskAcceptance, hasRiskAcceptance, parseRiskPlanning, readRiskPlanning, type RiskPlanning } from './riskPlanning';

export const riskRatings = [1, 2, 3, 4, 5] as const;
export const riskStatuses = ['open', 'in-progress', 'mitigated'] as const;
export const maxRiskRationaleLength = 2000;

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

type RatingEdit = NonNullable<Risk['targetRisk']>;
export type RiskEdit = Pick<Risk, 'likelihood' | 'impact' | 'status'> & {
  residualRisk: RatingEdit | null;
  targetRisk: RatingEdit | null;
  planning: RiskPlanning;
};
type RiskEditInput = Omit<RiskEdit, 'targetRisk' | 'planning'> & Partial<Pick<RiskEdit, 'targetRisk' | 'planning'>>;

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

function parseRating(value: unknown, requiresRationale: boolean): RatingEdit | null {
  if (!value || typeof value !== 'object') return null;
  const { likelihood, impact, rationale = '' } = value as Record<string, unknown>;
  if (!isRating(likelihood) || !isRating(impact)) return null;
  if (typeof rationale !== 'string' || rationale.length > maxRiskRationaleLength || (requiresRationale && !rationale.trim())) return null;
  return { likelihood, impact, rationale: rationale.trim() };
}

export function parseRiskEdit(value: unknown): RiskEditInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { likelihood, impact, status, residualRisk, targetRisk, planning } = value as Record<string, unknown>;
  if (!isRating(likelihood) || !isRating(impact)) return null;
  if (status !== 'open' && status !== 'in-progress' && status !== 'mitigated') return null;
  const residual = parseRating(residualRisk, true);
  const target = parseRating(targetRisk, false);
  const plan = parseRiskPlanning(planning);
  if (residualRisk !== null && !residual) return null;
  if (targetRisk != null && !target) return null;
  if (planning !== undefined && !plan) return null;
  return {
    likelihood, impact, status, residualRisk: residual,
    ...(targetRisk !== undefined && { targetRisk: target }),
    ...(plan && { planning: plan }),
  };
}

export function riskEditValues(risk: Risk): RiskEdit {
  const { likelihood, impact, status, residualRisk, targetRisk } = risk;
  return {
    likelihood, impact, status,
    residualRisk: residualRisk
      ? { likelihood: residualRisk.likelihood, impact: residualRisk.impact, rationale: residualRisk.rationale }
      : null,
    targetRisk: targetRisk ? {
      likelihood: targetRisk.likelihood, impact: targetRisk.impact, rationale: targetRisk.rationale?.trim() ?? '',
    } : null,
    planning: readRiskPlanning(risk),
  };
}

export function applyRiskEdit(
  risk: Risk, edit: RiskEdit, assessor: { assessedBy: string; assessedAt: string }, owner = risk.owner,
): Risk {
  const previous = riskEditValues(risk);
  const residualChanged = JSON.stringify(previous.residualRisk) !== JSON.stringify(edit.residualRisk);
  const assessmentChanged = previous.likelihood !== edit.likelihood || previous.impact !== edit.impact || residualChanged;
  const resetAcceptance = assessmentChanged && hasRiskAcceptance(risk);
  const planning = {
    ...edit.planning,
    acceptanceExpiresOn: !assessmentChanged && hasRiskAcceptance(risk) ? edit.planning.acceptanceExpiresOn : null,
  };
  const updated: Risk = {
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
  if (JSON.stringify(previous.targetRisk) !== JSON.stringify(edit.targetRisk)) {
    if (edit.targetRisk) updated.targetRisk = edit.targetRisk;
    else delete updated.targetRisk;
    updated.targetRiskRevision = (risk.targetRiskRevision ?? 0) + 1;
  }
  if (resetAcceptance || JSON.stringify(previous.planning) !== JSON.stringify(planning) ||
      (planning.ownerUserId && owner !== risk.owner)) {
    updated.ownerUserId = planning.ownerUserId ?? undefined;
    updated.owner = planning.ownerUserId ? owner : undefined;
    updated.acceptanceExpiresOn = planning.acceptanceExpiresOn ?? undefined;
    updated.reviewDueOn = planning.reviewDueOn ?? undefined;
    updated.planningRevision = (risk.planningRevision ?? 0) + 1;
  }
  // An acceptance applies to the assessment on which the decision was made.
  return assessmentChanged ? clearRiskAcceptance(updated) : updated;
}

/** Canvas changes can arrive with an older copy of fields edited in the risk table. */
export function preserveScopedRisk(incoming: Risk, saved: Risk): Risk {
  let merged = incoming;
  if ((incoming.targetRiskRevision ?? 0) < (saved.targetRiskRevision ?? 0)) {
    merged = { ...merged, targetRisk: saved.targetRisk, targetRiskRevision: saved.targetRiskRevision };
  }
  const incomingPlanning = incoming.planningRevision ?? 0;
  const savedPlanning = saved.planningRevision ?? 0;
  // A canvas revocation can clear acceptance without editing the saved plan.
  if (savedPlanning > 0 && incomingPlanning <= savedPlanning &&
      hasRiskAcceptance(merged) && !hasRiskAcceptance(saved)) {
    merged = clearRiskAcceptance(merged);
  }
  if (incomingPlanning < savedPlanning) {
    const { ownerUserId, owner, acceptanceExpiresOn, reviewDueOn, planningRevision } = saved;
    merged = {
      ...merged, ownerUserId, owner, reviewDueOn, planningRevision,
      acceptanceExpiresOn: hasRiskAcceptance(merged) ? acceptanceExpiresOn : undefined,
    };
  }
  return merged;
}

export function preserveRiskEdits(incoming: DiagramNode[], current: DiagramNode[]): DiagramNode[] {
  const nodesById = new Map(current.map((node) => [node.id, node]));
  return incoming.map((node) => {
    const saved = nodesById.get(node.id)?.data?.risks;
    const risks = node.data?.risks;
    if (!Array.isArray(saved) || !Array.isArray(risks) || !saved.length || !risks.length) return node;
    const risksById = new Map(saved.map((risk) => [risk.id, risk]));
    const merged = risks.map((risk) => {
      const previous = risksById.get(risk.id);
      return previous ? preserveScopedRisk(risk, previous) : risk;
    });
    return merged.some((risk, index) => risk !== risks[index]) ? { ...node, data: { ...node.data, risks: merged } } : node;
  });
}
