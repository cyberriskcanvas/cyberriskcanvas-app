import type { DiagramNode, Risk } from '@/types';
import { isComponentNode } from './diagramNodes';
import { isRating } from './riskAssessment';
import { assessmentRowKey } from './riskAssessmentTable';

type Rating = { likelihood: Risk['likelihood']; impact: Risk['impact']; rationale?: string };
export type AssessmentSnapshot = { original: Rating; target: Rating | null; residual: Rating | null };
export type AssessmentChange = {
  componentId: string; riskId: string; componentName: string; riskName: string;
  before: AssessmentSnapshot | null; after: AssessmentSnapshot | null;
};

function rating(value: Partial<Rating> | null | undefined): Rating | null {
  if (!value || !isRating(value.likelihood) || !isRating(value.impact)) return null;
  const rationale = typeof value.rationale === 'string' ? value.rationale.trim().slice(0, 2000) : '';
  return { likelihood: value.likelihood, impact: value.impact, ...(rationale && { rationale }) };
}

function snapshots(nodes: unknown[]) {
  const values = new Map<string, { componentId: string; riskId: string; componentName: string; riskName: string; value: AssessmentSnapshot }>();
  for (const node of nodes as DiagramNode[]) {
    if (!isComponentNode(node) || !Array.isArray(node.data.risks)) continue;
    const threats = new Map((Array.isArray(node.data.threats) ? node.data.threats : [])
      .filter((threat) => typeof threat?.id === 'string' && typeof threat.name === 'string')
      .map(({ id, name }) => [id, name]));
    for (const risk of node.data.risks) {
      if (!risk || typeof risk.id !== 'string' || typeof node.id !== 'string') continue;
      const original = rating({ likelihood: risk.likelihood, impact: risk.impact });
      if (!original) continue;
      values.set(assessmentRowKey({ componentId: node.id, id: risk.id }), {
        componentId: node.id, riskId: risk.id, componentName: typeof node.data.label === 'string' ? node.data.label.slice(0, 500) : node.id,
        riskName: (threats.get(risk.threatId) ?? risk.id).slice(0, 500),
        value: { original, target: rating(risk.targetRisk), residual: rating(risk.residualRisk) },
      });
    }
  }
  return values;
}

export function riskAssessmentChanges(before: unknown[], after: unknown[]): AssessmentChange[] {
  const previous = snapshots(before);
  const next = snapshots(after);
  const changes: AssessmentChange[] = [];
  for (const [key, { value, ...target }] of next) {
    const prior = previous.get(key)?.value ?? null;
    if (JSON.stringify(prior) !== JSON.stringify(value)) changes.push({ ...target, before: prior, after: value });
    previous.delete(key);
  }
  for (const { value, ...target } of previous.values()) changes.push({ ...target, before: value, after: null });
  return changes;
}
