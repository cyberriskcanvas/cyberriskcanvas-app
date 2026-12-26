import { describe, expect, it } from 'vitest';
import { verificationEnglish } from '@/i18n/verification';
import { versionComparisonEnglish } from '@/i18n/versionComparison';
import type { DiagramEdge, DiagramNode, Risk, SecurityTest } from '@/types';
import { compareVersionSnapshots, type VersionSide } from '../projectVersionDiff';
import { filterVersionChanges, presentVersionField } from '../versionComparisonPresentation';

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
  diagrams: [{ id: 'diagram', name: 'Gateway', nodes, edges }], ciLatest: [], requirements: [], sboms: [],
});

function verifiableComponent(): DiagramNode {
  const node = component('server', 10);
  const test: SecurityTest = {
    id: 'scan', title: 'Review scan outcome', targetComponent: 'server', source: 'manual', status: 'passed',
    precondition: '', testSteps: [], expectedResult: '', ciSource: 'sast',
  };
  node.data.securityTests = [test, { ...test, id: 'unlinked', title: 'Unlinked scan' }];
  node.data.measures = [{ id: 'measure', title: 'Review access', status: 'mitigated', securityTestIds: ['scan'] }];
  return node;
}

describe('compareVersionSnapshots', () => {
  it('ignores layout changes that leave the same zone and flags reassessment after a zone change', () => {
    const baseline = side([zone, component('service', 20)]);
    expect(compareVersionSnapshots(baseline, side([zone, component('service', 100)])).changes).toEqual([]);
    const shifted = compareVersionSnapshots(baseline, side([zone, component('service', 500)]));
    expect(shifted.changes).toMatchObject([{ category: 'components', kind: 'modified', fields: [{ name: 'zone' }] }]);
    expect(shifted.review).toMatchObject([{
      label: 'Unintended access', reasons: ['environment'],
      target: { diagramId: 'diagram', componentId: 'service', riskId: 'r1' },
    }]);
  });

  it('compares planned targets separately from actual assessments and established decisions', () => {
    const before = component('server', 10);
    const after = component('server', 10);
    after.data.risks = [{ ...risk, targetRisk: { likelihood: 1, impact: 3, rationale: '' } }];
    const result = compareVersionSnapshots(side([before]), side([after]));
    expect(result.changes).toMatchObject([{
      category: 'risks', kind: 'modified', fields: [{ name: 'targetRating', before: '', after: '1 × 3 = 3' }],
    }]);
    expect(result.review).toEqual([]);
  });

  it('compares each risk link by ID and resolves labels from its own snapshot', () => {
    const before = component('server', 10);
    const after = component('server', 10);
    before.data.assets = [
      { id: 'old', name: 'Access policy', category: 'data' },
      { id: 'missing', name: 'Service settings', category: 'data' },
    ];
    before.data.risks = [{ ...risk, assetIds: ['missing', 'old', 'old'] }];
    before.data.measures = [{ id: 'old', title: 'Review access', riskId: risk.id, status: 'open' }];
    after.data.assets = [{ id: 'new', name: 'Access policy', category: 'data' }];
    after.data.risks = [{ ...risk, assetIds: ['new', 'missing'] }];
    after.data.measures = [
      { id: 'old', title: 'Review access', status: 'open' },
      { id: 'new', title: 'Review configuration', riskId: risk.id, status: 'open' },
    ];
    const { changes } = compareVersionSnapshots(side([before]), side([after]));
    const treatment = changes.find(({ category }) => category === 'risks');
    expect(treatment?.fields).toHaveLength(5);
    expect(treatment?.fields).toEqual(expect.arrayContaining([
      { name: 'riskAsset:old', before: 'Access policy', after: '' },
      { name: 'riskAsset:new', before: '', after: 'Access policy' },
      { name: 'riskAsset:missing', before: 'Service settings', after: 'missing', afterLinkStatus: 'missing' },
      { name: 'riskMeasure:old', before: 'Review access', after: '' },
      { name: 'riskMeasure:new', before: '', after: 'Review configuration' },
    ]));
    const field = treatment!.fields.find(({ name }) => name === 'riskAsset:missing')!;
    expect(presentVersionField('risks', field, versionComparisonEnglish, verificationEnglish))
      .toEqual({ label: 'Linked asset', before: 'Service settings', after: 'Asset unavailable (missing)' });
    expect(filterVersionChanges(changes, { category: 'risks', kind: '', query: 'Review access' },
      versionComparisonEnglish, verificationEnglish)).toEqual([treatment]);

    before.data.risks = [{ ...risk, assetIds: ['old', 'missing'] }];
    const unchanged = { ...before, data: { ...before.data, risks: [{ ...risk, assetIds: ['missing', 'old'] }] } };
    expect(compareVersionSnapshots(side([before]), side([unchanged])).changes).toEqual([]);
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

  it('carries the exact measure identity for added, removed and modified measures across diagrams', () => {
    const before = side([component('server', 10)]);
    const after = side([component('server', 10)]);
    const measure = { id: 'm', title: 'Review access', status: 'open' as const };
    before.diagrams![0].nodes[0].data.measures = [measure];
    after.diagrams![0].nodes[0].data.measures = [{ ...measure, owner: 'New owner' }];
    const retired = component('server', 10);
    retired.data.measures = [measure];
    before.diagrams!.push({ id: 'archived-diagram', name: 'Archived gateway', nodes: [retired], edges: [] });
    after.diagrams!.push({ id: 'new-diagram', name: 'New gateway', nodes: [retired], edges: [] });

    const changes = compareVersionSnapshots(before, after).changes.filter(({ category }) => category === 'measures');
    expect(changes).toHaveLength(3);
    for (const [kind, diagramId] of [['modified', 'diagram'], ['removed', 'archived-diagram'], ['added', 'new-diagram']]) {
      expect(changes.find((item) => item.kind === kind)?.measure).toEqual({ diagramId, componentId: 'server', measureId: 'm' });
    }
  });

  it('marks clipped values even when the visible excerpts are identical', () => {
    const shared = 'Description '.repeat(24);
    const old = component('server', 10);
    const current = component('server', 10);
    old.data.description = shared + 'original';
    current.data.description = shared + 'new';
    const { changes } = compareVersionSnapshots(side([old]), side([current]));
    const excerpt = shared.slice(0, 237) + '…';
    expect(changes).toMatchObject([{
      category: 'components', kind: 'modified',
      fields: [{ name: 'description', before: excerpt, after: excerpt, truncated: true }],
    }]);
  });

  it('applies both comparison filters to the full change list', () => {
    const old = component('server', 10);
    const current = component('server', 10);
    const measures = Array.from({ length: 28 }, (_, index) => ({ id: `m${index}`, title: `Measure ${index}`, status: 'open' as const }));
    old.data.measures = measures;
    current.data.measures = [
      ...measures.map((measure) => ({ ...measure, owner: 'New owner' })),
      { id: 'new', title: 'Added measure', status: 'open' },
    ];
    current.data.description = 'Updated component';
    const { changes } = compareVersionSnapshots(side([old]), side([current]));
    const selected = filterVersionChanges(
      changes, { category: 'measures', kind: 'modified', query: '' }, versionComparisonEnglish, verificationEnglish,
    );
    expect(selected).toHaveLength(28);
    expect(selected.every(({ category, kind }) => category === 'measures' && kind === 'modified')).toBe(true);
  });

  it('compares effective CI outcomes for linked tests and their measures', () => {
    const snapshot = side([verifiableComponent()]);
    const passed = { ...snapshot, ciLatest: [{ source: 'sast', result: 'ok' }] };
    const failed = { ...snapshot, ciLatest: [{ source: 'sast', result: 'ok' }, { source: 'sast', result: 'findings' }] };
    expect(compareVersionSnapshots(passed, failed).changes).toMatchObject([
      { category: 'measures', kind: 'modified', fields: [{ name: 'verification', before: 'verified', after: 'failed' }] },
      { category: 'tests', kind: 'modified', label: 'Review scan outcome', fields: [{ name: 'status', before: 'passed', after: 'failed' }] },
    ]);
    expect(compareVersionSnapshots(snapshot, passed).changes).toMatchObject([
      { category: 'measures', fields: [{ name: 'verification', before: 'pending', after: 'verified' }] },
      { category: 'tests', fields: [{ name: 'status', before: 'untested', after: 'passed' }] },
    ]);
  });

  it('still compares planning edits when the baseline has no historical CI results', () => {
    const original = verifiableComponent();
    const updated = verifiableComponent();
    updated.data.measures![0].dueDate = '2027-01-15';
    const before = { ...side([original]), ciLatest: null };
    const after = { ...side([updated]), ciLatest: [{ source: 'sast', result: 'findings' }] };

    expect(compareVersionSnapshots(before, after)).toMatchObject({
      missingCi: { base: true, target: false },
      changes: [{ category: 'measures', fields: [{ name: 'dueDate', before: '', after: '2027-01-15' }] }],
    });
  });

  it('compares manual outcomes when neither side has historical CI data', () => {
    const original = verifiableComponent();
    const updated = verifiableComponent();
    const manual = { ...original.data.securityTests![0], ciSource: undefined };
    original.data.securityTests = [manual];
    updated.data.securityTests = [{ ...manual, status: 'failed' }];
    const before = { ...side([original]), ciLatest: null };
    const after = { ...side([updated]), ciLatest: null };
    expect(compareVersionSnapshots(before, after)).toMatchObject({
      missingCi: { base: false, target: false },
      changes: [
        { category: 'measures', fields: [{ name: 'verification', before: 'verified', after: 'failed' }] },
        { category: 'tests', fields: [{ name: 'status', before: 'passed', after: 'failed' }] },
      ],
    });
  });

  it('compares requirements even when an older release has no architecture snapshot', () => {
    const before = { ...side([]), diagrams: null };
    const after = side([component('server', 10)]);
    after.requirements = [{
      id: 'req', number: 1, revision: 1, title: 'Record access', rationale: '', acceptanceCriteria: 'Audit records exist',
      references: 'CRA ER.12', archived: false,
      ownerUserId: null, owner: '', verificationMethod: '', implementationStatus: 'open',
    }];
    const result = compareVersionSnapshots(before, after);
    expect(result.missingArchitecture).toBe(true);
    expect(result.changes).toMatchObject([{ category: 'requirements', kind: 'added', label: 'SR-001 · Record access' }]);
  });

  it('shows a reassignment between accounts with the same name and compares the verification method', () => {
    const before = side([]);
    const after = side([]);
    const requirement = {
      id: 'req', number: 1, revision: 1, title: 'Record access', rationale: '', acceptanceCriteria: 'Audit records exist',
      references: '', archived: false, ownerUserId: 'first', owner: 'Engineer', verificationMethod: 'Inspect the audit record',
      implementationStatus: 'open' as const,
    };
    before.requirements = [requirement];
    after.requirements = [{ ...requirement, revision: 2, ownerUserId: 'second', verificationMethod: 'Review the exported log' }];
    expect(compareVersionSnapshots(before, after).changes).toMatchObject([
      { category: 'requirements', kind: 'modified', fields: [
        { name: 'owner', before: 'Engineer (first)', after: 'Engineer (second)' },
        { name: 'verificationMethod', before: 'Inspect the audit record', after: 'Review the exported log' },
      ] },
    ]);
  });

  it('reports the requirement implementation state and direct risk links using stable requirement codes', () => {
    const before = side([component('server', 10)]);
    const linked = component('server', 10);
    linked.data.risks = [{ ...risk, securityRequirementIds: ['req'] }];
    const after = side([linked]);
    before.requirements = [{
      id: 'req', number: 1, revision: 1, title: 'Record access', rationale: '', acceptanceCriteria: 'Audit records exist',
      references: '', archived: false, ownerUserId: null, owner: '', verificationMethod: '', implementationStatus: 'open',
    }];
    after.requirements = [{ ...before.requirements[0], implementationStatus: 'implemented', revision: 2 }];
    expect(compareVersionSnapshots(before, after).changes).toMatchObject([
      { category: 'requirements', fields: [{ name: 'implementationStatus', before: 'open', after: 'implemented' }] },
      { category: 'risks', fields: [{ name: 'requirements', before: '', after: 'SR-001' }] },
    ]);
  });

  it('compares direct test links by scope and flags a retained file unavailable to the working version', () => {
    const node = verifiableComponent();
    const before = { ...side([node]), ciLatest: [{ source: 'sast', result: 'ok' }] };
    const after = { ...side([node]), ciLatest: [] };
    const link = { diagramId: 'diagram', componentId: 'server', testId: 'scan' };
    before.requirements = [{
      id: 'req', number: 1, revision: 1, title: 'Record access', rationale: '', acceptanceCriteria: 'Audit records exist',
      references: '', archived: false, ownerUserId: null, owner: '', verificationMethod: '', implementationStatus: 'open',
      testLinks: [link], evidenceIds: ['report'],
    }];
    after.requirements = [{ ...before.requirements[0], testLinks: [{ ...link, testId: 'unlinked' }] }];
    const file = { id: 'report', name: 'Assessment.pdf', diagramName: 'Gateway', available: true };
    const result = compareVersionSnapshots(
      { ...before, requirementEvidence: [file] },
      { ...after, requirementEvidence: [{ ...file, available: false }] },
    );
    const change = result.changes.find(({ category }) => category === 'requirements');
    const fields = change?.fields.map((field) => presentVersionField('requirements', field, versionComparisonEnglish, verificationEnglish));
    expect(fields).toEqual(expect.arrayContaining([
      { label: 'Linked security tests', before: 'Gateway · server · Review scan outcome · Passed', after: '—' },
      { label: 'Linked security tests', before: '—', after: 'Gateway · server · Unlinked scan · Untested' },
      { label: 'Linked evidence files', before: 'Assessment.pdf · Gateway', after: 'Assessment.pdf · Gateway · Linked evidence file unavailable' },
    ]));
    expect(fields).toHaveLength(3);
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
