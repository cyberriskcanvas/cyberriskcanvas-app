import { describe, expect, it } from 'vitest';
import type { DiagramEdge, DiagramNode, IecConduitAssessment, IecConduitControl, SecurityTest } from '@/types';
import { conduitContexts, conduitControlResults, preserveIecConduits, readIecConduitDraft } from '../iecConduits';

const test: SecurityTest = {
  id: 'check', title: 'Verify communication', targetComponent: 'Controller', precondition: '', testSteps: ['Check connection'],
  expectedResult: 'Traffic follows the configured rules', status: 'passed', source: 'manual', ciSource: 'sast',
};
const zone = (id: string, x: number): DiagramNode => ({ id, type: 'boundary', position: { x, y: 0 }, style: { width: 250, height: 200 }, data: { label: id } });
const component = (id: string, parentId?: string): DiagramNode => ({
  id, type: 'hardware', position: { x: parentId ? 5 : 800, y: 5 }, parentId, data: { label: id, securityTests: [test] },
});
const nodes = [zone('Plant', 0), zone('Service', 300), component('controller', 'Plant'), component('station', 'Service'),
  component('sensor', 'Plant'), component('outside')];
const connection: DiagramEdge = { id: 'conduit', source: 'controller', target: 'station', label: 'Operations', data: { protocol: 'HTTPS', port: 443, encrypted: true } };
const proof: IecConduitControl = { requirementId: 'SR 3.1', kind: 'test', componentId: 'station', testId: 'check' };
const exclusion: IecConduitControl = { requirementId: 'SR 3.3', kind: 'excluded', reason: 'Reviewed for this connection' };

function assess(edge: DiagramEdge, controls = [proof, exclusion]) {
  const [context] = conduitContexts(nodes, [edge]);
  const assessment: IecConduitAssessment = { revision: 1, basis: context.basis, target: 2, controls };
  return { ...edge, data: { ...edge.data, iecConduit: assessment } };
}

describe('IEC 62443 conduit assessments', () => {
  it('assesses each crossing separately, including links to unzoned components', () => {
    const contexts = conduitContexts(nodes, [connection, { ...connection, id: 'local', target: 'sensor' },
      { ...connection, id: 'external', target: 'outside' }, { ...connection, id: 'deleted', target: 'missing' }]);
    expect(contexts.map(({ edge, zones }) => [edge.id, zones])).toEqual([['conduit', ['Plant', 'Service']], ['external', ['Plant', null]]]);
  });

  it('uses the explicitly selected endpoint test, and stops crediting outdated or failed evidence', () => {
    const edge = assess(connection);
    const [context] = conduitContexts(nodes, [edge]);
    const [verified, excluded] = conduitControlResults(context, [{ source: 'sast', result: 'ok' }]).groups[2].rows;
    expect(verified).toMatchObject({ status: 'verified', evidence: { componentId: 'station' } });
    expect(excluded.status).toBe('excluded');
    expect(conduitControlResults(context, [{ source: 'sast', result: 'findings' }]).groups[2].rows[0].status).toBe('needs-evidence');
    const [moved] = conduitContexts(nodes, [{ ...edge, data: { ...edge.data, port: 8443 } }]);
    expect(conduitControlResults(moved, [{ source: 'sast', result: 'ok' }]).groups[2].rows.slice(0, 2).map(({ status }) => status))
      .toEqual(['outdated', 'outdated']);
    const [removed] = conduitContexts(nodes.map((node) => node.id === 'station' ? { ...node, data: { ...node.data, securityTests: [] } } : node), [edge]);
    expect(conduitControlResults(removed, []).groups[2].rows[0]).toMatchObject({ status: 'needs-evidence', testStatus: null });
  });

  it('validates catalogue scope, unique requirements and reasoned exclusions', () => {
    expect(readIecConduitDraft({ target: 2, controls: [proof, exclusion] })).toMatchObject({ target: 2, controls: [proof, exclusion] });
    expect(readIecConduitDraft({ target: 5, controls: [] })).toBeNull();
    expect(readIecConduitDraft({ target: 1, controls: [{ ...proof, requirementId: 'SR 3.4' }] })).toBeNull();
    expect(readIecConduitDraft({ target: 2, controls: [proof, proof] })).toBeNull();
    expect(readIecConduitDraft({ target: 2, controls: [{ ...exclusion, reason: '   ' }] })).toBeNull();
  });

  it('preserves a newer scoped assessment across older canvas snapshots while applying connection changes', () => {
    const saved = assess(connection);
    const stale = { ...connection, data: { ...connection.data, port: 8443 } };
    expect(preserveIecConduits([stale], [saved], true)[0].data).toMatchObject({ port: 8443, iecConduit: saved.data.iecConduit });
    expect(preserveIecConduits([stale], [saved])[0].data?.iecConduit).toEqual(saved.data.iecConduit);
    expect(preserveIecConduits([saved], [stale], true)[0].data?.iecConduit).toBeUndefined();
  });
});
