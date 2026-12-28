import { describe, expect, it } from 'vitest';
import { captureLibraryComponent, newNodeFromLibrary } from '../componentLibrary';

const source = {
  label: 'Plant controller',
  componentType: 'plc',
  assets: [{ id: 'asset', name: 'Commands', category: 'data', integrity: 5 }],
  threats: [{ id: 'threat', name: 'Command tampering', stride: 'T', source: 'cve', description: 'Validate commands' }],
  risks: [{ id: 'risk', threatId: 'threat', acceptedBy: 'Original owner' }],
  sbomComponentKeys: ['firmware-package'],
  measures: [
    { id: 'measure', title: 'Validate commands', status: 'done', assigneeId: 'original-user', dueDate: '2026-10-28',
      evidence: 'internal link', securityTestIds: ['test', 'test', 'external-test'] },
    { id: 'acceptance', title: 'Accept the risk', status: 'risk-accepted' },
  ],
  securityTests: [
    { id: 'test', title: 'Validate input', targetComponent: 'Controller 1', precondition: '', testSteps: ['Submit command'],
      expectedResult: 'Input is validated', status: 'passed', source: 'manual', ciSource: 'sast',
      threatId: 'threat', requirementId: 'CR 1.1', evidence: 'original run' },
    { id: 'external-test', title: 'Verify project requirement', targetComponent: 'Controller 1', precondition: '', testSteps: [],
      expectedResult: 'Works', status: 'passed', source: 'manual', threatId: 'other-threat', requirementId: 'project-requirement' },
  ],
};

describe('component library', () => {
  it('captures reusable data and clears project-specific decisions and evidence', () => {
    const snapshot = captureLibraryComponent('hardware', source);
    expect(snapshot?.data.assets).toMatchObject([{ id: 'asset', integrity: 5 }]);
    expect(snapshot?.data.threats).toMatchObject([{ id: 'threat', source: 'template', draft: true }]);
    expect(snapshot?.data.measures).toEqual([
      { id: 'measure', title: 'Validate commands', status: 'open', securityTestIds: ['test', 'external-test'] },
    ]);
    expect(snapshot?.data.securityTests).toMatchObject([
      { id: 'test', status: 'untested', threatId: 'threat', requirementId: 'CR 1.1', ciSource: undefined },
      { id: 'external-test', status: 'untested', threatId: undefined, requirementId: undefined },
    ]);
    expect(snapshot?.data).not.toHaveProperty('risks');
    expect(snapshot?.data).not.toHaveProperty('sbomComponentKeys');
    expect(snapshot?.data.securityTests?.[0]).not.toHaveProperty('evidence');
    expect(captureLibraryComponent('boundary', source)).toBeNull();
  });

  it('pins copies to the selected version and assigns independent IDs to each linked record', () => {
    const snapshot = captureLibraryComponent('hardware', source);
    if (!snapshot) throw new Error('Invalid test component');
    let id = 0;
    const insert = () => newNodeFromLibrary({ entryId: 'entry', version: 2, name: 'Controller', snapshot },
      { x: 10, y: 20 }, () => `copy-${++id}`);
    const copies = [insert(), insert()];
    const ids = copies.flatMap(({ id, data }) => [
      id, ...[data.assets, data.threats, data.securityTests, data.measures].flatMap((rows) => (rows ?? []).map((row) => row.id)),
    ]);
    expect(new Set(ids).size).toBe(12);
    for (const { data } of copies) {
      expect(data.componentLibrary).toEqual({ entryId: 'entry', version: 2, name: 'Controller' });
      expect(data.securityTests?.[0].threatId).toBe(data.threats?.[0].id);
      expect(data.measures?.[0].securityTestIds).toEqual(data.securityTests?.map((test) => test.id));
    }
    expect(snapshot.data.measures?.[0].id).toBe('measure');
  });
});
