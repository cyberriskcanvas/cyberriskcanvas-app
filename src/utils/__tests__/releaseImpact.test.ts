import { expect, it } from 'vitest';
import type { DiagramEdge, DiagramNode } from '@/types';
import { buildReleaseImpact, type ImpactSide } from '../releaseImpact';

function node(id: string): DiagramNode {
  return { id, type: 'software', position: { x: 0, y: 0 }, data: {
    label: id, exposure: 'none',
    threats: [{ id: 'threat', name: `Threat ${id}`, stride: 'I' }],
    risks: [{ id: 'risk', threatId: 'threat', likelihood: 3, impact: 4, level: 'high', status: 'open', acceptedBy: 'Reviewer' }],
    securityTests: [{ id: 'test', title: `Verify ${id}`, targetComponent: id, precondition: '', testSteps: ['Check'],
      expectedResult: 'Allowed', status: 'passed', source: 'manual' }],
    measures: [{ id: 'measure', title: 'Review controls', status: 'mitigated', securityTestIds: ['test'],
      evidenceFiles: [{ id: `file-${id}`, name: `Evidence ${id}` }] }],
  } };
}

function side(nodes: DiagramNode[], edges: DiagramEdge[] = [], diagramId = 'main'): ImpactSide {
  return { diagrams: [{ id: diagramId, name: diagramId, nodes, edges }], requirements: [], sboms: [], ciLatest: [], operatingProfile: null };
}

it('flags the endpoints of a changed interface and their existing decisions, tests and evidence', () => {
  const edge = { id: 'interface', source: 'a', target: 'b', data: { encrypted: true } };
  const nodes = [node('a'), node('b'), node('unrelated')];
  const baseline = side(nodes, [edge]);
  const target = side(nodes, [{ ...edge, data: { encrypted: false } }]);
  const items = buildReleaseImpact(baseline, target);
  expect(items.map(({ label }) => label)).toEqual([
    'a → b', 'Evidence a', 'Evidence b', 'Threat a', 'Threat b', 'Verify a', 'Verify b',
  ]);
  expect(items.find(({ label }) => label === 'Verify a')?.reason).toBe('context');
  expect(buildReleaseImpact(baseline, baseline)).toEqual([]);
});

it('detects changed and removed evidence without confusing matching test IDs in another diagram', () => {
  const before = side([node('a')]);
  const updated = node('a');
  updated.data.securityTests![0].expectedResult = 'Blocked';
  updated.data.measures![0].evidenceFiles = [];
  const after = side([updated]);
  const other = node('a');
  other.data.measures![0].evidenceFiles = [{ id: 'file-other-a', name: 'Other evidence' }];
  const untouched = side([other], [], 'other').diagrams!;
  const items = buildReleaseImpact({ ...before, diagrams: [...before.diagrams!, ...untouched] },
    { ...after, diagrams: [...after.diagrams!, ...untouched] });
  expect(items.filter(({ kind }) => kind === 'test')).toMatchObject([{ label: 'Verify a', location: 'main · a', reason: 'changed' }]);
  expect(items.find(({ label }) => label === 'Evidence a')?.reason).toBe('changed');
  expect(items.some(({ location }) => location?.startsWith('other'))).toBe(false);
});
