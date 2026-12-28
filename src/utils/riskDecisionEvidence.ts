import type { DiagramNode, Risk } from '@/types';
import { parseLinkedIds } from './measureVerification';
import { hasRiskAcceptance } from './riskPlanning';

export type RiskDecisionEvidence = Pick<NonNullable<Risk['decisionEvidence']>, 'residual' | 'acceptance'>;

export function parseRiskDecisionEvidence(value: unknown): RiskDecisionEvidence | null {
  if (!value || typeof value !== 'object') return null;
  const { residual, acceptance } = value as Record<string, unknown>;
  const residualIds = parseLinkedIds(residual);
  const acceptanceIds = parseLinkedIds(acceptance);
  return residualIds && acceptanceIds ? { residual: residualIds, acceptance: acceptanceIds } : null;
}

export function readRiskDecisionEvidence(risk: Risk): RiskDecisionEvidence {
  const evidence = parseRiskDecisionEvidence(risk.decisionEvidence);
  return {
    residual: risk.residualRisk ? evidence?.residual ?? [] : [],
    acceptance: hasRiskAcceptance(risk) ? evidence?.acceptance ?? [] : [],
  };
}

export function collectRiskDecisionEvidence(diagrams: readonly { id: string; name: string; nodes: unknown }[]) {
  return diagrams.flatMap((diagram) => {
    if (!Array.isArray(diagram.nodes)) return [];
    return (diagram.nodes as DiagramNode[]).flatMap(({ id, type, data }) => {
      if (type !== 'hardware' && type !== 'software') return [];
      const threatNames = new Map((data.threats ?? []).map((threat) => [threat.id, threat.name]));
      return (data.risks ?? []).flatMap((risk) => {
        const evidence = readRiskDecisionEvidence(risk);
        if (evidence.residual.length === 0 && evidence.acceptance.length === 0) return [];
        return [{
          diagramId: diagram.id, diagramName: diagram.name, componentId: id, componentLabel: data.label,
          riskId: risk.id, riskName: threatNames.get(risk.threatId) ?? risk.id, evidence,
          residual: evidence.residual.length ? risk.residualRisk : undefined,
          acceptance: evidence.acceptance.length
            ? { actor: risk.acceptedBy, date: risk.acceptanceDate, reason: risk.acceptanceReason } : undefined,
        }];
      });
    });
  });
}
