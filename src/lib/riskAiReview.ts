import type { NodeData, Risk } from '@/types';
import { calcRiskLevel, isRating, riskAssessmentMethod } from '@/utils/riskAssessment';
import { readRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
import { hasRiskAcceptance } from '@/utils/riskPlanning';
import { promptText, readCitedReviewPoint } from './aiSuggestions';

export const riskReviewAreas = ['rationale', 'treatment', 'evidence'] as const;

export function riskReviewContext(data: NodeData, risk: Risk, availableFiles: ReadonlySet<string>) {
  const threat = data.threats?.find(({ id }) => id === risk.threatId);
  const measures = (data.measures ?? []).filter(({ riskId }) => riskId === risk.id)
    .sort((a, b) => a.id.localeCompare(b.id));
  const evidence = readRiskDecisionEvidence(risk);
  const availability = (ids: string[]) => ({ linked: ids.length, available: ids.filter((id) => availableFiles.has(id)).length });
  const assessment = (rating: Pick<Risk, 'likelihood' | 'impact'> & { rationale?: string } | null | undefined) => {
    if (!rating || !isRating(rating.likelihood) || !isRating(rating.impact)) return null;
    const { likelihood, impact } = rating;
    return { likelihood, impact, level: calcRiskLevel(likelihood, impact), rationale: promptText(rating.rationale, 2000) };
  };
  return {
    identifiers: {
      threat: risk.threatId, measures: measures.map(({ id }) => id), evidence,
      availableEvidence: [...new Set([...evidence.residual, ...evidence.acceptance])].filter((id) => availableFiles.has(id)).sort(),
    },
    facts: {
      component: promptText(data.label),
      threat: { ref: 'T', name: promptText(threat?.name), description: promptText(threat?.description, 800) },
      assessments: {
        initial: { ref: 'I', rating: assessment(risk) },
        target: { ref: 'G', rating: assessment(risk.targetRisk) },
        residual: { ref: 'R', rating: assessment(risk.residualRisk) },
      },
      measures: measures.map((measure, index) => ({
        ref: `M${index + 1}`, title: promptText(measure.title), description: promptText(measure.description, 600), status: measure.status,
      })),
      evidence: {
        ref: 'E', residual: availability(evidence.residual), acceptance: availability(evidence.acceptance),
        hasAcceptance: hasRiskAcceptance(risk),
      },
      method: riskAssessmentMethod,
    },
  };
}

export function riskReviewSources(context: ReturnType<typeof riskReviewContext>) {
  return new Set(['T', 'I', 'G', 'R', 'E', ...context.facts.measures.map(({ ref }) => ref)]);
}

export function readRiskReviewPoint(raw: unknown, allowedSources: ReadonlySet<string>) {
  return readCitedReviewPoint(raw, riskReviewAreas, allowedSources);
}
