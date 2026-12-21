import { getRequirementsForSL, type SLLevel } from '@/data/iec62443';
import { effectiveTestStatus, type CiLatest } from '@/lib/ciTestStatus';
import type { DiagramEdge, DiagramNode, IecConduitAssessment, IecConduitControl, IecConduitDraft } from '@/types';
import { iecFoundationalRequirements } from './iecZoneGaps';
import { zonesOf } from './modelCheck';

export const conduitExclusionLimit = 500;
export const conduitLevels = [1, 2, 3, 4] as const;
export const emptyConduitDraft: IecConduitDraft = { target: null, controls: [] };

export function readConduitLevel(value: unknown): SLLevel | null {
  return conduitLevels.find((level) => level === value) ?? null;
}

export function validConduitId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 && !value.includes('\0');
}

export function readIecConduitDraft(value: unknown): IecConduitDraft | null {
  if (!value || typeof value !== 'object') return null;
  const { target: rawTarget, controls: rawControls } = value as Record<string, unknown>;
  const target = readConduitLevel(rawTarget);
  if (rawTarget !== null && target === null) return null;
  const requirements = target ? getRequirementsForSL(target, '3-3') : [];
  if (!Array.isArray(rawControls) || rawControls.length > requirements.length) return null;
  const allowed = new Set(requirements.map(({ id }) => id));
  const controls: IecConduitControl[] = [];
  for (const raw of rawControls) {
    if (!raw || typeof raw !== 'object') return null;
    const { requirementId, kind, componentId, testId, reason } = raw as Record<string, unknown>;
    if (typeof requirementId !== 'string' || !allowed.delete(requirementId)) return null;
    if (kind === 'test' && validConduitId(componentId) && validConduitId(testId)) {
      controls.push({ requirementId, kind, componentId, testId });
    } else if (kind === 'excluded' && typeof reason === 'string' && reason.trim() && reason.length <= conduitExclusionLimit && !reason.includes('\0')) {
      controls.push({ requirementId, kind, reason: reason.trim() });
    } else return null;
  }
  return { target, controls };
}

export function readIecConduitAssessment(value: unknown): IecConduitAssessment | null {
  const draft = readIecConduitDraft(value);
  if (!draft) return null;
  const { basis, revision } = value as Record<string, unknown>;
  if (typeof basis !== 'string' || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) return null;
  return { ...draft, basis, revision };
}

export function conduitTestKey(componentId: string, testId: string) {
  return JSON.stringify([componentId, testId]);
}

export function conduitContexts(nodes: DiagramNode[], edges: DiagramEdge[]) {
  const zones = zonesOf(nodes);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return edges.flatMap((edge) => {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target || !zones.has(source.id) || !zones.has(target.id) || source.type === 'note' || target.type === 'note') return [];
    const sourceZone = zones.get(source.id) ?? null;
    const targetZone = zones.get(target.id) ?? null;
    if (sourceZone === targetZone) return [];
    const zoneLabel = (id: string | null) => id ? (byId.get(id)?.data?.label || id) : null;
    const endpoints = [source.data?.label || source.id, target.data?.label || target.id] as const;
    const basis = JSON.stringify([source.id, target.id, sourceZone, targetZone, edge.sourceHandle, edge.targetHandle,
      edge.data?.protocol, edge.data?.port, edge.data?.encrypted]);
    const tests = [source, target].flatMap((node) => (node.data?.securityTests ?? []).map((test) => ({
      key: conduitTestKey(node.id, test.id), componentId: node.id, label: node.data.label || node.id, test,
    })));
    return [{ edge, assessment: readIecConduitAssessment(edge.data?.iecConduit), basis, endpoints, tests, zones: [zoneLabel(sourceZone), zoneLabel(targetZone)] as const }];
  });
}

export type ConduitContext = ReturnType<typeof conduitContexts>[number];

export function conduitControlResults(context: ConduitContext, ci: CiLatest[]) {
  const { assessment, basis, tests } = context;
  const target = assessment?.target ?? null;
  const outdated = !!target && assessment?.basis !== basis;
  const decisions = new Map(assessment?.controls.map((control) => [control.requirementId, control]));
  const byKey = new Map(tests.map((test) => [test.key, test]));
  const requirements = target ? getRequirementsForSL(target, '3-3') : [];
  const rows = requirements.map((requirement) => {
    const control = decisions.get(requirement.id);
    const evidence = control?.kind === 'test' ? byKey.get(conduitTestKey(control.componentId, control.testId)) : undefined;
    const testStatus = evidence ? effectiveTestStatus(evidence.test, ci) : null;
    const status: 'outdated' | 'excluded' | 'verified' | 'needs-evidence' | 'open' = outdated ? 'outdated' : control?.kind === 'excluded' ? 'excluded'
      : testStatus === 'passed' ? 'verified' : control?.kind === 'test' ? 'needs-evidence' : 'open';
    return { requirement, control, status, evidence, testStatus };
  });
  return { target, outdated, groups: iecFoundationalRequirements.map((category) => ({
    category, rows: rows.filter(({ requirement }) => requirement.category === category),
  })) };
}

/** Retain scoped edits when a full edge snapshot was made before they arrived. */
export function preserveIecConduits(incoming: DiagramEdge[], saved: DiagramEdge[], authoritative = false) {
  const existing = new Map(saved.map((edge) => [edge.id, edge.data?.iecConduit]));
  return incoming.map((edge) => {
    if (!existing.has(edge.id)) return edge;
    const current = existing.get(edge.id);
    const previous = edge.data?.iecConduit;
    if ((!previous && !current) || (!authoritative && (previous?.revision ?? 0) >= (current?.revision ?? 0))) return edge;
    return { ...edge, data: { ...edge.data, iecConduit: current } };
  });
}
