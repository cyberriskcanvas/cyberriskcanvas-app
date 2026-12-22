import { describe, expect, it } from 'vitest';
import type { DiagramEdge, DiagramNode, SecurityTest } from '@/types';
import { conduitContexts } from '@/utils/iecConduits';
import { readIecLevelDraft } from '@/utils/iecSecurityLevels';
import { iecLevelBasisScopes } from '../iecSecurityLevels';

const draft = { target: 3, achieved: 2, evidenceUrl: 'https://evidence.example.test/report', rationale: ' Reviewed report. ' };
const zone = (id: string, x: number): DiagramNode => ({ id, type: 'boundary', position: { x, y: 0 }, style: { width: 400, height: 300 }, data: { label: id } });
const check: SecurityTest = {
  id: 'check', title: 'Verify access', requirementId: 'CR 1.1', targetComponent: 'Controller', precondition: '', testSteps: ['Check access'],
  expectedResult: 'Permissions enforced', status: 'passed', source: 'manual', ciSource: 'sast',
};
const node = (id: string, parentId: string): DiagramNode => ({
  id, type: 'hardware', parentId, position: { x: 10, y: 10 }, data: { label: id, securityLevel: 'SL-3',
    iec62443: [{ requirementId: 'CR 1.1', status: 'compliant' }], securityTests: [check] },
});
const graph = [zone('Plant', 0), zone('Service', 500), node('Controller', 'Plant'), node('Station', 'Service')];
const edge: DiagramEdge = { id: 'link', source: 'Controller', target: 'Station', data: { protocol: 'HTTPS', port: 443 } };
const ci = [{ source: 'sast', result: 'ok' }];

describe('recorded IEC security levels', () => {
  it('requires an explicit level, evidence URL and rationale while allowing target-only plans', () => {
    expect(readIecLevelDraft(draft)).toEqual({ ...draft, rationale: 'Reviewed report.' });
    expect(readIecLevelDraft({ target: 1, achieved: null })).toEqual({ target: 1, achieved: null, rationale: null, evidenceUrl: null });
    expect(readIecLevelDraft({ ...draft, achieved: 0 })?.achieved).toBe(0);
    expect(readIecLevelDraft({ ...draft, achieved: 5 })).toBeNull();
    expect(readIecLevelDraft({ ...draft, rationale: ' ' })).toBeNull();
    for (const evidenceUrl of ['javascript:ignored', 'https:host', 'https://u:p@host', 'https://host/foo\nbar']) {
      expect(readIecLevelDraft({ ...draft, evidenceUrl })).toBeNull();
    }
  });

  it('reports the modeled scopes and does not infer levels from the catalogue', () => {
    const scopes = iecLevelBasisScopes(graph, [edge], ci);
    expect(scopes.map(({ scopeType, scopeId, suggestedTarget }) => [scopeType, scopeId, suggestedTarget])).toEqual([
      ['zone', 'Plant', 3], ['zone', 'Service', 3], ['conduit', 'link', null],
    ]);
    expect(scopes[0].rows).toHaveLength(7);
    expect(scopes[0].rows[0]).toEqual({ category: 'IAC', basis: expect.any(String) });
  });

  it('keeps stable records across graph ordering but notices test scope and CI result changes', () => {
    const scopes = iecLevelBasisScopes(graph, [edge], ci);
    expect(iecLevelBasisScopes(graph.toReversed(), [edge], ci)).toEqual(scopes);
    const failed = iecLevelBasisScopes(graph, [edge], [{ source: 'sast', result: 'findings' }]);
    expect(failed[0].rows[0].basis).not.toBe(scopes[0].rows[0].basis);
    expect(failed[0].rows[1].basis).toBe(scopes[0].rows[1].basis);
    const [context] = conduitContexts(graph, [edge]);
    const assessedEdge: DiagramEdge = { ...edge, data: { ...edge.data, iecConduit: {
      revision: 1, basis: context.basis, target: 2, controls: [{ kind: 'test', requirementId: 'SR 3.1', testId: 'check', componentId: 'Station' }],
    } } };
    const original = iecLevelBasisScopes(graph, [assessedEdge], ci).at(-1);
    const changed = iecLevelBasisScopes(graph, [{ ...assessedEdge, data: { ...assessedEdge.data, port: 8443 } }], ci).at(-1);
    expect(changed?.rows[2].basis).not.toBe(original?.rows[2].basis);
  });
});
