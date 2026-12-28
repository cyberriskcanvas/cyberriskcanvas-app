import type { OperatingProfile } from '@/lib/protectionProfile';
import { compareVersionSnapshots, type VersionSide } from './projectVersionDiff';
import { readRiskDecisionEvidence } from './riskDecisionEvidence';

export type ImpactKind = 'assumption' | 'risk' | 'test' | 'evidence';
export type ImpactReason = 'changed' | 'context';
export type ReleaseImpactItem = {
  id: string;
  kind: ImpactKind;
  reason: ImpactReason;
  label: string;
  location?: string;
};
export type ReleaseImpactDecision = { itemId: string; note: string; reviewer: string; reviewedAt: string };
export type ImpactSide = VersionSide & { operatingProfile?: OperatingProfile | null };

const key = (...parts: string[]) => JSON.stringify(parts);

export function parseReleaseImpactKey(raw: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((part) => typeof part === 'string') ? parsed : null;
  } catch {
    return null;
  }
}
const contextFields = new Set(['zone', 'protection', 'exposure', 'authentication', 'scope', 'personalData', 'version', 'artifactHash', 'sbomLinks', 'securityLevel']);
const connectionFields = new Set(['source', 'target', 'protocol', 'port', 'encrypted']);

function profileValue(profile: OperatingProfile | null | undefined) {
  if (!profile) return profile;
  return { ...profile, assumptions: [...profile.assumptions].sort(), customAssumptions: [...profile.customAssumptions].sort() };
}

function assets(side: ImpactSide) {
  const tests = new Map<string, { id: string; component: string; label: string; location: string }>();
  const evidence = new Map<string, {
    id: string; label: string; locations: string[]; associations: string[]; components: Set<string>;
  }>();
  function addEvidence(id: string, label: string, component: string, association: string, location: string) {
    const item = evidence.get(id) ?? { id, label, locations: [], associations: [], components: new Set<string>() };
    if (item.label === id) item.label = label;
    item.locations.push(location);
    item.associations.push(association);
    item.components.add(component);
    evidence.set(id, item);
  }
  for (const diagram of side.diagrams ?? []) {
    for (const { id, data } of diagram.nodes) {
      const component = key(diagram.id, id);
      const location = `${diagram.name} · ${data.label}`;
      for (const test of data.securityTests ?? []) {
        const testKey = key(diagram.id, id, test.id);
        tests.set(testKey, { id: testKey, component, label: test.title, location });
      }
      for (const measure of data.measures ?? []) {
        if (measure.evidenceLink?.trim()) {
          addEvidence(key('link', component, measure.id), measure.evidenceLink.trim(), component,
            key(component, 'measure-link', measure.id, measure.evidenceLink.trim()), location);
        }
        for (const file of measure.evidenceFiles ?? []) {
          addEvidence(file.id, file.name, component, key(component, 'measure', measure.id), location);
        }
      }
      for (const risk of data.risks ?? []) {
        const links = readRiskDecisionEvidence(risk);
        for (const kind of ['residual', 'acceptance'] as const) {
          for (const evidenceId of links[kind]) addEvidence(evidenceId, evidenceId, component, key(component, kind, risk.id), location);
        }
      }
    }
  }
  for (const requirement of side.requirements) {
    for (const id of requirement.evidenceIds ?? []) addEvidence(id, id, key('requirement', requirement.id),
      key('requirement', requirement.id), requirement.title);
  }
  return { tests, evidence };
}

export function buildReleaseImpact(before: ImpactSide, after: ImpactSide): ReleaseImpactItem[] {
  if (!before.diagrams || !after.diagrams) return [];
  const { changes, review } = compareVersionSnapshots(before, after);
  const items = new Map<string, ReleaseImpactItem>();
  const affected = new Set<string>();
  const changedTests = new Set<string>();
  const baseline = assets(before);
  const target = assets(after);
  function add(kind: ImpactKind, id: string, label: string, reason: ImpactReason, location?: string) {
    const identity = key(kind, id);
    items.set(identity, { id: identity, kind, reason, label, ...(location && { location }) });
  }
  const profileChanged = before.operatingProfile !== undefined && after.operatingProfile !== undefined &&
    JSON.stringify(profileValue(before.operatingProfile)) !== JSON.stringify(profileValue(after.operatingProfile));
  if (profileChanged) add('assumption', 'product', '', 'changed');

  for (const change of changes) {
    if (change.category === 'components' && (change.kind !== 'modified' || change.fields.some(({ name }) => contextFields.has(name)))) {
      affected.add(change.id);
      if (change.fields.some(({ name }) => contextFields.has(name))) {
        add('assumption', change.id, change.label, 'changed', change.location);
      }
    }
    if (change.category === 'connections' && (change.kind !== 'modified' || change.fields.some(({ name }) => connectionFields.has(name)))) {
      add('assumption', key('connection', change.id), change.label, 'changed', change.location);
      const parsed = parseReleaseImpactKey(change.id);
      if (parsed && parsed.length >= 2) {
        const [diagramId, edgeId] = parsed;
        for (const side of [before, after]) {
          const edge = side.diagrams?.find(({ id }) => id === diagramId)?.edges.find(({ id }) => id === edgeId);
          if (edge) for (const id of [edge.source, edge.target]) affected.add(key(diagramId, id));
        }
      }
    }
    if (change.category === 'tests') changedTests.add(change.id);
    if (change.category === 'measures' && change.fields.some(({ name }) => name === 'tests')) {
      const parsed = parseReleaseImpactKey(change.id);
      if (parsed && parsed.length >= 2) affected.add(key(parsed[0], parsed[1]));
    }
    if (change.category === 'requirements') {
      affected.add(key('requirement', change.id));
      for (const side of [before, after]) {
        const requirement = side.requirements.find(({ id }) => id === change.id);
        for (const test of requirement?.testLinks ?? []) changedTests.add(key(test.diagramId, test.componentId, test.testId));
      }
    }
  }
  for (const risk of review) {
    add('risk', risk.id, risk.label, 'context', risk.location);
    if (risk.target) affected.add(key(risk.target.diagramId, risk.target.componentId));
  }
  const evidenceContexts = new Set(affected);
  for (const id of new Set([...target.tests.keys(), ...baseline.tests.keys()])) {
    const test = target.tests.get(id) ?? baseline.tests.get(id)!;
    if (changedTests.has(id)) {
      add('test', id, test.label, 'changed', test.location);
      evidenceContexts.add(test.component);
    }
    else if (profileChanged || affected.has(test.component)) add('test', id, test.label, 'context', test.location);
  }
  if (profileChanged || evidenceContexts.size) {
    const decisions = new Set(before.diagrams.flatMap((diagram) => diagram.nodes.flatMap(({ id, data }) =>
      (data.risks ?? []).filter((risk) => risk.acceptedBy || risk.acceptedByProfile || risk.residualRisk)
        .map((risk) => key(diagram.id, id, risk.id)))));
    for (const diagram of after.diagrams) {
      for (const { id, data } of diagram.nodes) {
        if (!profileChanged && !evidenceContexts.has(key(diagram.id, id))) continue;
        for (const risk of data.risks ?? []) {
          const identity = key(diagram.id, id, risk.id);
          if (!decisions.has(identity)) continue;
          const name = data.threats?.find(({ id }) => id === risk.threatId)?.name ?? risk.id;
          add('risk', identity, name, 'context', `${diagram.name} · ${data.label}`);
        }
      }
    }
  }

  for (const id of new Set([...target.evidence.keys(), ...baseline.evidence.keys()])) {
    const previous = baseline.evidence.get(id);
    const current = target.evidence.get(id);
    const evidence = current ?? previous!;
    const changed = !previous || !current ||
      JSON.stringify([...new Set(previous.associations)].sort()) !== JSON.stringify([...new Set(current.associations)].sort());
    const location = [...new Set(evidence.locations)].sort().join(' · ');
    if (changed) add('evidence', id, evidence.label, 'changed', location);
    else if (profileChanged || [...evidence.components].some((component) => evidenceContexts.has(component))) {
      add('evidence', id, evidence.label, 'context', location);
    }
  }
  return [...items.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
