import { describe, expect, it } from 'vitest';
import type { DiagramNode, SecurityTest } from '@/types';
import {
  describeSbomArchitecture, indexSbomLocations, parseSbomDeploymentKey, sbomComponentKeys,
  sbomDeploymentKey, setSbomComponentKey,
} from '../sbomArchitecture';

const first = 'pkg:npm/demo@1.2.0';
const second = 'pkg:npm/demo@2.0.0';

describe('SBOM architecture links', () => {
  it('keeps links for exact package versions and updates each identity independently', () => {
    expect(setSbomComponentKey([first, first], second, true)).toEqual([first, second]);
    expect(setSbomComponentKey([first, second], first, false)).toEqual([second]);
    expect(setSbomComponentKey([first], first, true)).toEqual([first]);
    expect(sbomComponentKeys([first, null, '', '  untrimmed', 'z'.repeat(1025), first])).toEqual([first]);
  });

  it('distinguishes separately reported versions for a versionless PURL', () => {
    const purl = 'pkg:npm/@scope/demo?repository_url=https://example.com/a@b';
    const first = sbomDeploymentKey(purl, '1.2.0');
    const second = sbomDeploymentKey(purl, '2.0.0');
    expect(first).not.toBe(second);
    expect(parseSbomDeploymentKey(first)).toEqual({ key: purl, version: '1.2.0' });
    expect(parseSbomDeploymentKey(purl)).toBeNull();
    expect(sbomDeploymentKey('pkg:npm/@scope/demo@1.2.0', null)).toBe('pkg:npm/@scope/demo@1.2.0');
    expect(sbomDeploymentKey('demo@1.2.0', '1.2.0')).toBe('demo@1.2.0');
  });

  it('indexes locations across diagrams without conflating reused node IDs or renamed versions', () => {
    const zone: DiagramNode = { id: 'zone', type: 'boundary', position: { x: 0, y: 0 }, data: { label: 'Plant network' } };
    const gateway: DiagramNode = {
      id: 'gateway', type: 'hardware', position: { x: 12, y: 15 }, parentId: 'zone',
      data: { label: 'Gateway', exposure: 'local-network', sbomComponentKeys: [first] },
    };
    const other: DiagramNode = { ...gateway, data: { label: 'Console', exposure: 'internet', sbomComponentKeys: [first, second] } };
    const data = describeSbomArchitecture([
      { id: 'plant', name: 'Plant', nodes: [zone, gateway] },
      { id: 'remote', name: 'Remote', nodes: [other] },
    ]);
    expect(data).toMatchObject([
      { diagramId: 'plant', componentId: 'gateway', name: 'Gateway', exposure: 'local-network', zone: 'Plant network' },
      { diagramId: 'remote', componentId: 'gateway', name: 'Console', exposure: 'internet', zone: null },
    ]);
    const index = indexSbomLocations(data);
    expect(index.get(first)?.map(({ name }) => name)).toEqual(['Gateway', 'Console']);
    expect(index.get(second)?.map(({ name }) => name)).toEqual(['Console']);
    expect(index.get('pkg:npm/demo@3.0.0')).toBeUndefined();
  });

  it('summarises confirmed asset ratings and measures verified by the selected CI results', () => {
    const test: SecurityTest = {
      id: 't', title: 'Control check', targetComponent: 'gateway', precondition: '', testSteps: [], expectedResult: '',
      status: 'passed', source: 'manual', ciSource: 'sast',
    };
    const node: DiagramNode = {
      id: 'gateway', type: 'hardware', position: { x: 0, y: 0 }, data: {
        label: 'Gateway',
        assets: [
          { id: 'a', name: 'Data', category: 'data', confidentiality: 2, availability: 5 },
          { id: 'b', name: 'Unrated', category: 'data' },
          { id: 'c', name: 'Draft', category: 'data', confidentiality: 5, draft: true },
        ],
        measures: [
          { id: 'm', title: 'Control', status: 'mitigated', securityTestIds: ['t'] },
          { id: 'incomplete', title: 'Pending', status: 'mitigated', securityTestIds: ['t', 'deleted'] },
          { id: 'accepted', title: 'Risk accepted', status: 'risk-accepted', securityTestIds: ['t'] },
        ],
        securityTests: [test],
      },
    };
    const diagrams = [{ id: 'plant', name: 'Plant', nodes: [node] }];
    expect(describeSbomArchitecture(diagrams, [{ source: 'sast', result: 'ok' }])[0]).toMatchObject({
      assets: [{ id: 'a', name: 'Data', protectionNeed: 5 }, { id: 'b', name: 'Unrated', protectionNeed: null }],
      verifiedMeasures: 1,
    });
    expect(describeSbomArchitecture(diagrams)[0].verifiedMeasures).toBe(0);
  });
});
