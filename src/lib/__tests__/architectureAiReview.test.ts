import { describe, expect, it } from 'vitest';
import type { DiagramEdge, DiagramNode } from '@/types';
import { architectureContext, readArchitecturePoint } from '../architectureAiReview';

const node = (id: string, type: DiagramNode['type'], data: DiagramNode['data']): DiagramNode => ({
  id, type, data, position: { x: 1, y: 1 },
});

describe('architecture review context', () => {
  it('keeps reference assignment stable and shares architecture fields rather than canvas records', () => {
    const controller = { ...node('controller-id', 'hardware', { label: 'Controller', description: 'Handles requests', privateField: 'private' }), parentId: 'boundary-id' };
    const station = node('station-id', 'software', { label: 'Station' });
    const zone = node('boundary-id', 'boundary', { label: 'Lab' });
    const note = node('note-id', 'note', { label: 'Note contents' });
    const edge: DiagramEdge = { id: 'edge-id', source: controller.id, target: station.id, data: { protocol: 'HTTPS', encrypted: true } };
    const context = architectureContext('Architecture', [station, note, controller, zone], [edge], null);

    expect(context).toEqual(architectureContext('Architecture', [zone, controller, station, note], [edge], null));
    expect(context.targets).toEqual({ nodes: { C1: 'controller-id', C2: 'station-id', Z1: 'boundary-id' }, edges: { L1: 'edge-id' } });
    expect(context.facts.components[0]).toMatchObject({ label: 'Controller', zone: 'Z1' });
    expect(context.facts.interfaces).toMatchObject([{ ref: 'L1', source: 'C1', target: 'C2', encrypted: true }]);
    expect(JSON.stringify(context.facts)).not.toMatch(/controller-id|edge-id|private|Note contents|position/);
  });

  it('retains explicit false and treats omitted interface encryption as undocumented', () => {
    const nodes = [node('a', 'hardware', { label: 'A' }), node('b', 'hardware', { label: 'B' })];
    const context = architectureContext('Architecture', nodes, [
      { id: 'a', source: 'a', target: 'b', data: { encrypted: false } },
      { id: 'b', source: 'a', target: 'b' },
    ], null);
    expect(context.facts.interfaces.map(({ encrypted }) => encrypted)).toEqual([false, null]);
  });

  it('rejects unknown sources and accepts only architecture review areas', () => {
    const point = { area: 'interfaces', observation: 'Purpose is unclear.', nextStep: 'Document the purpose.', sources: ['L1', 'L1'] };
    const allowed = new Set(['D', 'L1']);
    expect(readArchitecturePoint(point, allowed)).toMatchObject({ sources: ['L1'] });
    expect(readArchitecturePoint({ ...point, sources: ['L8'] }, allowed)).toBeNull();
    expect(readArchitecturePoint({ ...point, area: 'other' }, allowed)).toBeNull();
  });
});
