import { describe, expect, it } from 'vitest';
import type { DiagramNode, NodeData, SecurityTest } from '@/types';
import { collectIecZoneGaps } from '../iecZoneGaps';

const boundary: DiagramNode = { id: 'cabinet', type: 'boundary', position: { x: 0, y: 0 }, style: { width: 400, height: 300 }, data: { label: 'Cabinet' } };
const component = (id: string, data: Partial<NodeData>, parentId?: string): DiagramNode => ({
  id, type: 'hardware', position: { x: parentId ? 5 : 800, y: 5 }, parentId, data: { label: id, ...data },
});
const check: SecurityTest = {
  id: 'check', title: 'Verify authentication', requirementId: 'CR 1.1', targetComponent: 'Controller', precondition: '',
  testSteps: ['Check authentication'], expectedResult: 'Permissions enforced', status: 'passed', source: 'manual', ciSource: 'sast',
};

describe('IEC 62443 gap analysis by zone', () => {
  it('groups components by their modelled zone and records missing targets separately', () => {
    const [cabinet, outside] = collectIecZoneGaps([boundary,
      component('Controller', { securityLevel: 'SL-2' }, 'cabinet'), component('Sensor', {}, 'cabinet'),
      component('Service', { securityLevel: 'SL-3', iecPart: '3-3' }),
    ], []);
    expect(cabinet).toMatchObject({ label: 'Cabinet', targets: [2], missingTargets: [{ id: 'Sensor', label: 'Sensor' }] });
    expect(outside).toMatchObject({ label: null, targets: [3] });
    expect(outside.categories[0].rows[0].requirementId).toBe('SR 1.1');
  });

  it('requires both a compliant mapping and passing linked tests and excludes inapplicable requirements', () => {
    const node = component('Controller', {
      securityLevel: 'SL-2',
      iec62443: [
        { requirementId: 'CR 1.1', status: 'compliant' },
        { requirementId: 'CR 1.2', status: 'compliant' },
        { requirementId: 'CR 1.3', status: 'not-applicable' },
        { requirementId: 'CR 1.4', status: 'partial' },
      ],
      securityTests: [check, { ...check, id: 'partial-evidence', ciSource: undefined, requirementId: 'CR 1.4' }],
    }, 'cabinet');
    const passed = collectIecZoneGaps([boundary, node], [{ source: 'sast', result: 'ok' }])[0].categories[0];
    expect(passed.verified).toBe(1);
    expect(passed.needsEvidence).toBe(1);
    expect(passed.rows.find(({ requirementId }) => requirementId === 'CR 1.4')?.status).toBe('open');
    expect(passed.rows.some(({ requirementId }) => requirementId === 'CR 1.3')).toBe(false);
    const failed = collectIecZoneGaps([boundary, node], [{ source: 'sast', result: 'findings' }])[0].categories[0];
    expect(failed.verified).toBe(0);
    expect(failed.needsEvidence).toBe(2);
    expect(failed.rows[0].tests[0].status).toBe('failed');
  });
});
