import type { DiagramNode, Risk } from '@/types';
import { isDateKey } from './measurePlanning';
import { isRecordId } from './validation';

type BulkRiskTarget = { componentId: string; riskId: string };
export type BulkRiskSelection = BulkRiskTarget & { expected: string };
export type RiskPlanningChanges = { ownerUserId?: string | null; reviewDueOn?: string | null };
export type RiskPlanningUpdate = BulkRiskTarget & {
  plan: { ownerUserId: string | null; owner: string | null; reviewDueOn: string | null; planningRevision: number };
};

function isId(value: unknown): value is string {
  return isRecordId(value, { nonBlank: true });
}

export const maxBulkRiskSelection = 500;

export function parseBulkRiskPlanning(input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const { diagramId, versionId, selection, changes } = input as Record<string, unknown>;
  if (!isId(diagramId) || !isId(versionId) || !Array.isArray(selection) || !selection.length ||
      selection.length > maxBulkRiskSelection ||
      !changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
  const { ownerUserId, reviewDueOn } = changes as Record<string, unknown>;
  if ((ownerUserId === undefined && reviewDueOn === undefined) ||
      (ownerUserId !== undefined && ownerUserId !== null && !isId(ownerUserId)) ||
      (reviewDueOn !== undefined && reviewDueOn !== null && !isDateKey(reviewDueOn))) return null;

  const targets: BulkRiskSelection[] = [];
  const seen = new Set<string>();
  for (const entry of selection) {
    if (!entry || typeof entry !== 'object') return null;
    const { componentId, riskId, expected } = entry;
    if (!isId(componentId) || !isId(riskId) || typeof expected !== 'string' || !expected) return null;
    const key = JSON.stringify([componentId, riskId]);
    if (seen.has(key)) return null;
    seen.add(key);
    targets.push({ componentId, riskId, expected });
  }
  return { diagramId, versionId, selection: targets, changes: { ownerUserId, reviewDueOn } };
}

export function riskPlanningSnapshot(risk: Risk): string {
  // PostgreSQL JSONB and the canvas can serialize the same risk with different object key order.
  return JSON.stringify(risk, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
}

function byComponent<T extends BulkRiskTarget>(entries: readonly T[]) {
  const components = new Map<string, Map<string, T>>();
  for (const entry of entries) {
    let risks = components.get(entry.componentId);
    if (!risks) components.set(entry.componentId, risks = new Map());
    risks.set(entry.riskId, entry);
  }
  return components;
}

export function applyRiskPlanningUpdates(nodes: DiagramNode[], updates: readonly RiskPlanningUpdate[]): DiagramNode[] {
  const byNode = byComponent(updates);
  return nodes.map((node) => {
    const updates = byNode.get(node.id);
    if (!updates || !node.data.risks) return node;
    const risks = node.data.risks.map((risk) => {
      const plan = updates.get(risk.id)?.plan;
      if (!plan || plan.planningRevision <= (risk.planningRevision ?? 0)) return risk;
      return {
        ...risk, ownerUserId: plan.ownerUserId ?? undefined, owner: plan.owner ?? undefined,
        reviewDueOn: plan.reviewDueOn ?? undefined, planningRevision: plan.planningRevision,
      };
    });
    return { ...node, data: { ...node.data, risks } };
  });
}

export function planBulkRiskUpdates(
  nodes: DiagramNode[], selection: readonly BulkRiskSelection[], changes: RiskPlanningChanges, owner?: string,
): { status: 'conflict'; conflicts: BulkRiskTarget[] } | { status: 'saved'; updates: RiskPlanningUpdate[] } {
  const components = new Map(nodes.map((node) => [node.id, new Map(node.data.risks?.map((risk) => [risk.id, risk]))]));
  const conflicts: BulkRiskTarget[] = [];
  const updates: RiskPlanningUpdate[] = [];
  for (const { componentId, riskId, expected } of selection) {
    const risk = components.get(componentId)?.get(riskId);
    if (!risk || riskPlanningSnapshot(risk) !== expected) {
      conflicts.push({ componentId, riskId });
      continue;
    }
    const ownerUserId = changes.ownerUserId === undefined ? risk.ownerUserId : changes.ownerUserId ?? undefined;
    const nextOwner = changes.ownerUserId === undefined ? risk.owner : owner;
    const reviewDueOn = changes.reviewDueOn === undefined ? risk.reviewDueOn : changes.reviewDueOn ?? undefined;
    if (ownerUserId === risk.ownerUserId && nextOwner === risk.owner && reviewDueOn === risk.reviewDueOn) continue;
    updates.push({
      componentId, riskId,
      plan: {
        ownerUserId: ownerUserId ?? null, owner: nextOwner ?? null, reviewDueOn: reviewDueOn ?? null,
        planningRevision: (risk.planningRevision ?? 0) + 1,
      },
    });
  }
  return conflicts.length ? { status: 'conflict', conflicts } : { status: 'saved', updates };
}
