import type { DiagramNode } from '@/types';
import type { RiskTarget } from './riskAssessment';

export type RequirementRiskReference = RiskTarget & {
  diagramName: string;
  componentLabel: string;
  riskLabel: string;
  securityRequirementIds: string[];
};

export function collectRequirementRiskReferences(
  diagrams: readonly { id: string; name: string; nodes: unknown }[],
): RequirementRiskReference[] {
  return diagrams.flatMap((diagram) => {
    if (!Array.isArray(diagram.nodes)) return [];
    return (diagram.nodes as DiagramNode[]).flatMap((node) => {
      if (node.type === 'boundary' || node.type === 'note') return [];
      const threats = new Map((node.data.threats ?? []).map(({ id, name }) => [id, name]));
      return (node.data.risks ?? []).flatMap((risk) => risk.securityRequirementIds?.length ? [{
        diagramId: diagram.id, diagramName: diagram.name,
        componentId: node.id, componentLabel: String(node.data.label ?? node.id),
        riskId: risk.id, riskLabel: threats.get(risk.threatId) ?? risk.id,
        securityRequirementIds: risk.securityRequirementIds,
      }] : []);
    });
  });
}
