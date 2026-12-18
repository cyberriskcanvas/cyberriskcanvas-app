import { describe, expect, it } from 'vitest';
import type { DiagramEdge, DiagramNode, Risk } from '@/types';
import { compareVersionSnapshots, type VersionSide } from '../projectVersionDiff';

const risk: Risk = {
  id: 'r1', threatId: 'threat', level: 'medium', likelihood: 3, impact: 3, status: 'open', acceptedBy: 'Reviewer',
};

const component = (id: string, x: number): DiagramNode => ({
  id, type: 'software', position: { x, y: 30 }, data: {
    label: id, risks: [risk], threats: [{ id: 'threat', name: 'Unintended access', stride: 'S' }],
  },
});
const zone: DiagramNode = {
  id: 'zone', type: 'boundary', position: { x: 0, y: 0 }, width: 400, height: 300, data: { label: 'Protected network' },
};
const side = (nodes: DiagramNode[], edges: DiagramEdge[] = []): VersionSide => ({
  diagrams: [{ id: 'diagram', name: 'Gateway', nodes, edges }], requirements: [], sboms: [],
});

describe('compareVersionSnapshots', () => {
  it('ignores layout changes that leave the same zone and flags reassessment after a zone change', () => {
    const baseline = side([zone, component('service', 20)]);
    expect(compareVersionSnapshots(baseline, side([zone, component('service', 100)])).changes).toEqual([]);
    const shifted = compareVersionSnapshots(baseline, side([zone, component('service', 500)]));
    expect(shifted.changes).toMatchObject([{ category: 'components', kind: 'modified', fields: [{ name: 'zone' }] }]);
    expect(shifted.review).toMatchObject([{ label: 'Unintended access', reasons: ['environment'] }]);
  });

  it('assigns a connection review to both affected components when encryption changes', () => {
    const nodes = [component('server', 10), component('client', 500)];
    const edge = { id: 'interface', source: 'client', target: 'server', data: { encrypted: false, protocol: 'HTTP' } };
    const result = compareVersionSnapshots(side(nodes, [edge]), side(nodes, [{ ...edge, data: { encrypted: true, protocol: 'HTTPS' } }]));
    expect(result.changes).toMatchObject([{ category: 'connections', kind: 'modified', fields: [
      { name: 'protocol', before: 'HTTP', after: 'HTTPS' }, { name: 'encrypted', before: 'false', after: 'true' },
    ] }]);
    expect(result.review).toHaveLength(2);
    expect(result.review.every(({ reasons }) => reasons.includes('connections'))).toBe(true);
  });

  it('distinguishes connection notes from a change that crosses a trust zone', () => {
    const nodes = [zone, component('server', 10), component('client', 150)];
    const edge = { id: 'interface', source: 'client', target: 'server', data: { encrypted: true, description: 'Old note' } };
    const before = side(nodes, [edge]);
    const noted = compareVersionSnapshots(before, side(nodes, [{ ...edge, data: { ...edge.data, description: 'New note' } }]));
    expect(noted.changes).toHaveLength(1);
    expect(noted.review).toEqual([]);
    const crossed = compareVersionSnapshots(before, side([zone, nodes[1], component('client', 600)], [edge]));
    expect(crossed.review.map(({ reasons }) => reasons)).toEqual([['connections'], ['environment', 'connections']]);
  });

  it('uses stable item IDs, ignores reference ordering and counts new diagram content', () => {
    const node = component('server', 10);
    node.data.measures = [{ id: 'm', title: 'Verify access', status: 'open', securityTestIds: ['a', 'b'] }];
    const before = side([node]);
    const edited: DiagramNode = {
      ...node, data: { ...node.data, measures: [{ ...node.data.measures[0], securityTestIds: ['b', 'a'] }] },
    };
    const after = side([edited]);
    after.diagrams!.push({ id: 'another-diagram', name: 'Second diagram', nodes: [edited], edges: [] });
    const result = compareVersionSnapshots(before, after);
    expect(result.changes.map(({ category, kind }) => [category, kind])).toEqual([
      ['components', 'added'], ['threats', 'added'], ['risks', 'added'], ['measures', 'added'],
    ]);
  });

  it('compares requirements even when an older release has no architecture snapshot', () => {
    const before = { ...side([]), diagrams: null };
    const after = side([component('server', 10)]);
    after.requirements = [{
      id: 'req', number: 1, revision: 1, title: 'Record access', rationale: '', acceptanceCriteria: 'Audit records exist',
      references: 'CRA ER.12', archived: false,
    }];
    const result = compareVersionSnapshots(before, after);
    expect(result.missingArchitecture).toBe(true);
    expect(result.changes).toMatchObject([{ category: 'requirements', kind: 'added', label: 'SR-001 · Record access' }]);
  });

  it('compares package versions in shared parts without counting an absent SBOM as package removal', () => {
    const before = side([]);
    const after = side([]);
    const lib = (version: string) => ({
      name: 'library', version, purl: `pkg:npm/@scope/library@${version}?repository_url=https://example.com`,
      licenses: ['MIT'], direct: true,
    });
    before.sboms = [{ part: 'backend', components: [lib('1.0'), lib('1.1')] }, { part: 'frontend', components: [lib('1.0')] }];
    after.sboms = [{ part: 'backend', components: [lib('1.1'), lib('2.0')] }, { part: 'docs', components: [lib('2.0')] }];
    const result = compareVersionSnapshots(before, after);
    expect(result.sbomBaseOnly).toEqual(['frontend']);
    expect(result.sbomTargetOnly).toEqual(['docs']);
    expect(result.changes).toMatchObject([{ category: 'sbom', kind: 'modified', location: 'backend',
      fields: [{ name: 'versions', before: '1.0, 1.1', after: '1.1, 2.0' }],
    }]);
  });
});
