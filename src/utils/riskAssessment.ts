import type { DiagramNode, Measure, Risk, RiskLevel, Threat } from '@/types';
import { clearRiskAcceptance, hasRiskAcceptance, parseRiskPlanning, readRiskPlanning, type RiskPlanning } from './riskPlanning';
import { parseLinkedIds } from './measureVerification';
import { parseRiskDecisionEvidence, readRiskDecisionEvidence, type RiskDecisionEvidence } from './riskDecisionEvidence';
import { isRecordId } from './validation';

export const riskRatings = [1, 2, 3, 4, 5] as const;
export const riskAssessmentMethod = {
  formula: 'likelihood * impact',
  likelihood: riskRatings,
  impact: riskRatings,
  minimumScores: { critical: 20, high: 12, medium: 6, low: 2, negligible: 1 },
} as const;
export const STRIDE_RISK_DEFAULTS: Record<Threat['stride'], Pick<Risk, 'likelihood' | 'impact'>> = {
  S: { likelihood: 3, impact: 4 },
  T: { likelihood: 3, impact: 4 },
  R: { likelihood: 2, impact: 3 },
  I: { likelihood: 3, impact: 3 },
  D: { likelihood: 4, impact: 3 },
  E: { likelihood: 2, impact: 5 },
};
export const riskStatuses = ['open', 'in-progress', 'mitigated'] as const;
export const maxRiskRationaleLength = 2000;

export type RiskTarget = { diagramId: string; componentId: string; riskId: string };
export type RiskAssessmentTarget = Omit<RiskTarget, 'diagramId'> & { versionId: string };

function isTargetId(value: unknown): value is string {
  return isRecordId(value);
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
  requirementIds: string[];
  assetIds: string[];
  decisionEvidence: RiskDecisionEvidence;
};
type OptionalRiskFields = 'targetRisk' | 'planning' | 'requirementIds' | 'assetIds' | 'decisionEvidence';
type RiskEditInput = Omit<RiskEdit, OptionalRiskFields> & Partial<Pick<RiskEdit, OptionalRiskFields>>;

export function calcRiskLevel(likelihood: number, impact: number): RiskLevel {
  const score = likelihood * impact;
  const { critical, high, medium, low } = riskAssessmentMethod.minimumScores;
  if (score >= critical) return 'critical';
  if (score >= high) return 'high';
  if (score >= medium) return 'medium';
  if (score >= low) return 'low';
  return 'negligible';
}

export function isRating(value: unknown): value is Risk['likelihood'] {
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
  const { likelihood, impact, status, residualRisk, targetRisk, planning, requirementIds, assetIds, decisionEvidence } = value as Record<string, unknown>;
  if (!isRating(likelihood) || !isRating(impact)) return null;
  if (status !== 'open' && status !== 'in-progress' && status !== 'mitigated') return null;
  const residual = parseRating(residualRisk, true);
  const target = parseRating(targetRisk, false);
  const plan = parseRiskPlanning(planning);
  const links = parseLinkedIds(requirementIds);
  const assets = parseLinkedIds(assetIds);
  const evidence = parseRiskDecisionEvidence(decisionEvidence);
  if (residualRisk !== null && !residual) return null;
  if (targetRisk != null && !target) return null;
  if (planning !== undefined && !plan) return null;
  if (requirementIds !== undefined && !links) return null;
  if (assetIds !== undefined && !assets) return null;
  if (decisionEvidence !== undefined && !evidence) return null;
  return {
    likelihood, impact, status, residualRisk: residual,
    ...(targetRisk !== undefined && { targetRisk: target }),
    ...(plan && { planning: plan }),
    ...(links && { requirementIds: links }),
    ...(assets && { assetIds: assets }),
    ...(evidence && { decisionEvidence: evidence }),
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
    requirementIds: parseLinkedIds(risk.securityRequirementIds ?? []) ?? [],
    assetIds: parseLinkedIds(risk.assetIds ?? []) ?? [],
    decisionEvidence: readRiskDecisionEvidence(risk),
  };
}

export function applyRiskEdit(
  risk: Risk, edit: RiskEdit, assessor: { assessedBy: string; assessedByUserId?: string; assessedAt: string }, owner = risk.owner,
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
  if (assessmentChanged) {
    updated.assessmentRevision = (risk.assessmentRevision ?? 0) + 1;
  }
  if (previous.status !== edit.status) {
    updated.statusRevision = (risk.statusRevision ?? 0) + 1;
  }
  if (JSON.stringify(previous.targetRisk) !== JSON.stringify(edit.targetRisk)) {
    if (edit.targetRisk) updated.targetRisk = edit.targetRisk;
    else delete updated.targetRisk;
    updated.targetRiskRevision = (risk.targetRiskRevision ?? 0) + 1;
  }
  if (JSON.stringify(previous.requirementIds) !== JSON.stringify(edit.requirementIds)) {
    updated.securityRequirementIds = edit.requirementIds;
    updated.requirementLinksRevision = (risk.requirementLinksRevision ?? 0) + 1;
  }
  if (JSON.stringify(previous.assetIds) !== JSON.stringify(edit.assetIds)) {
    updated.assetIds = edit.assetIds;
    updated.assetLinksRevision = (risk.assetLinksRevision ?? 0) + 1;
  }
  if (resetAcceptance || JSON.stringify(previous.planning) !== JSON.stringify(planning) ||
      (planning.ownerUserId && owner !== risk.owner)) {
    updated.ownerUserId = planning.ownerUserId ?? undefined;
    updated.owner = planning.ownerUserId ? owner : undefined;
    updated.acceptanceExpiresOn = planning.acceptanceExpiresOn ?? undefined;
    updated.reviewDueOn = planning.reviewDueOn ?? undefined;
    updated.planningRevision = (risk.planningRevision ?? 0) + 1;
  }
  // An acceptance and its evidence apply to the assessment on which the decision was made.
  const result = assessmentChanged ? clearRiskAcceptance(updated) : updated;
  const decisionEvidence = {
    residual: result.residualRisk ? edit.decisionEvidence.residual : [],
    acceptance: hasRiskAcceptance(result) ? edit.decisionEvidence.acceptance : [],
  };
  if (JSON.stringify(previous.decisionEvidence) !== JSON.stringify(decisionEvidence) ||
      (residualChanged && decisionEvidence.residual.length > 0)) {
    result.decisionEvidence = { ...decisionEvidence, revision: (risk.decisionEvidence?.revision ?? 0) + 1 };
  }
  return result;
}

/** Canvas changes can arrive with an older copy of fields edited in the risk table. */
export function preserveScopedRisk(incoming: Risk, saved: Risk): Risk {
  let merged = incoming;
  if ((incoming.assessmentRevision ?? 0) < (saved.assessmentRevision ?? 0)) {
    const { likelihood, impact, level, residualRisk, assessmentRevision } = saved;
    const ratingChanged = likelihood !== incoming.likelihood || impact !== incoming.impact;
    merged = {
      ...(ratingChanged ? clearRiskAcceptance(merged) : merged),
      likelihood, impact, level, residualRisk, assessmentRevision,
    };
    if (ratingChanged && hasRiskAcceptance(saved)) {
      const { acceptedBy, acceptanceReason, acceptedByProfile, acceptanceDate, acceptanceExpiresOn, decisionEvidence } = saved;
      merged = { ...merged, acceptedBy, acceptanceReason, acceptedByProfile, acceptanceDate, acceptanceExpiresOn, decisionEvidence };
    }
  }
  if ((incoming.statusRevision ?? 0) < (saved.statusRevision ?? 0)) {
    merged = { ...merged, status: saved.status, statusRevision: saved.statusRevision };
  }
  if ((incoming.targetRiskRevision ?? 0) < (saved.targetRiskRevision ?? 0)) {
    merged = { ...merged, targetRisk: saved.targetRisk, targetRiskRevision: saved.targetRiskRevision };
  }
  if ((incoming.requirementLinksRevision ?? 0) < (saved.requirementLinksRevision ?? 0)) {
    merged = { ...merged, securityRequirementIds: saved.securityRequirementIds, requirementLinksRevision: saved.requirementLinksRevision };
  }
  if ((incoming.assetLinksRevision ?? 0) < (saved.assetLinksRevision ?? 0)) {
    merged = { ...merged, assetIds: saved.assetIds, assetLinksRevision: saved.assetLinksRevision };
  }
  if ((incoming.decisionEvidence?.revision ?? 0) < (saved.decisionEvidence?.revision ?? 0)) {
    const { residualRisk, acceptanceReason, acceptedBy, acceptanceDate, acceptedByProfile, decisionEvidence } = saved;
    merged = { ...merged, residualRisk, acceptanceReason, acceptedBy, acceptanceDate, acceptedByProfile, decisionEvidence };
  }
  const incomingPlanning = incoming.planningRevision ?? 0;
  const savedPlanning = saved.planningRevision ?? 0;
  const incomingAssessment = incoming.assessmentRevision ?? 0;
  const savedAssessment = saved.assessmentRevision ?? 0;
  // A canvas revocation or table reassessment can clear acceptance without editing the saved plan.
  if (((savedPlanning > 0 && incomingPlanning <= savedPlanning) ||
       (savedAssessment > 0 && incomingAssessment <= savedAssessment)) &&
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
    const saved = nodesById.get(node.id)?.data;
    if (!saved) return node;
    const risks = Array.isArray(node.data?.risks) ? node.data.risks : undefined;
    const risksById = new Map(Array.isArray(saved.risks) ? saved.risks.map((risk) => [risk.id, risk]) : []);
    const merged = risks?.map((risk) => {
      const previous = risksById.get(risk.id);
      return previous ? preserveScopedRisk(risk, previous) : risk;
    });
    let data = merged?.some((risk, index) => risk !== risks?.[index]) ? { ...node.data, risks: merged } : node.data;
    const revision = data.riskMeasureRevision ?? 0;
    if (revision < (saved.riskMeasureRevision ?? 0)) {
      const currentIds = new Set(data.measures?.map(({ id }) => id));
      const created = (saved.measures ?? []).filter((measure) =>
        (measure.riskCreationRevision ?? 0) > revision && !currentIds.has(measure.id));
      // Only backfill measures added after the incoming canvas was last updated.
      data = {
        ...data, riskMeasureRevision: saved.riskMeasureRevision,
        ...(created.length > 0 && { measures: [...(data.measures ?? []), ...created] }),
      };
    }
    return data === node.data ? node : { ...node, data };
  });
}

export const maxRiskMeasureTitleLength = 200;
export type RiskMeasureDraft = Pick<Measure, 'id' | 'title'>;

export function parseRiskMeasureDraft(value: unknown): RiskMeasureDraft | null {
  if (!value || typeof value !== 'object') return null;
  const { id, title } = value as Record<string, unknown>;
  if (!isTargetId(id) || typeof title !== 'string' || title.length > maxRiskMeasureTitleLength || !title.trim()) return null;
  return { id, title: title.trim() };
}
