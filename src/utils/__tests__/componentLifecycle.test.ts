import { describe, expect, it } from 'vitest';
import type { NodeData } from '@/types';
import { captureLibraryComponent, newNodeFromLibrary } from '../componentLibrary';
import { applyLibraryRevisions, libraryRevisionFloor, planLibraryLifecycle } from '../componentLibraryRevisions';
import { preserveLibraryUpdates } from '../componentLibraryUpdates';
import { lifecycleMilestones, lifecyclePatch, parseComponentLifecycle, readComponentLifecycle } from '../componentLifecycle';

const pin = { entryId: 'plc', version: 1, name: 'Controller' };
const source = { label: 'Plant controller', componentType: 'plc' } satisfies NodeData;

describe('component lifecycle', () => {
  it('validates calendar dates and public web links and reads older records defensively', () => {
    expect(parseComponentLifecycle({ manufacturer: '  Example Controls  ', supportEnd: '2032-02-29', endOfLife: '2030-12-31',
      lifecycleSource: 'https://EXAMPLE.test/lifecycle', unrelated: 'ignored' })).toEqual({ manufacturer: 'Example Controls',
      supportEnd: '2032-02-29', endOfLife: '2030-12-31', lifecycleSource: 'https://example.test/lifecycle' });
    expect(parseComponentLifecycle({ supportEnd: '2031-02-29' })).toBeNull();
    expect(parseComponentLifecycle({ supportEnd: '2031-10-12T00:00:00.000Z' })).toBeNull();
    expect(parseComponentLifecycle({ lifecycleSource: 'javascript:alert(1)' })).toBeNull();
    expect(parseComponentLifecycle({ lifecycleSource: 'https://user:password@example.test/' })).toBeNull();
    expect(readComponentLifecycle({ manufacturer: 'Example Controls', endOfLife: '2030-06-31' })).toEqual({ manufacturer: 'Example Controls' });
    expect(parseComponentLifecycle({ manufacturer: '', supportEnd: '', endOfLife: '', lifecycleSource: '' })).toEqual({});
  });

  it('treats the support deadline as inclusive and end of life as effective on its date', () => {
    const lifecycle = { supportEnd: '2030-10-01', endOfLife: '2030-10-01' };
    expect(lifecycleMilestones(lifecycle, '2030-09-30')).toEqual({ supportEnded: false, endOfLifeReached: false });
    expect(lifecycleMilestones(lifecycle, '2030-10-01')).toEqual({ supportEnded: false, endOfLifeReached: true });
    expect(lifecycleMilestones(lifecycle, '2030-10-02')).toEqual({ supportEnded: true, endOfLifeReached: true });
  });

  it('captures and inserts lifecycle data with the selected library version', () => {
    const first = captureLibraryComponent('hardware', source);
    const second = captureLibraryComponent('hardware', { ...source, componentLifecycle: { manufacturer: 'Example Controls', endOfLife: '2030-01-02' },
      componentLifecycleRevision: 4 });
    expect(first?.data).not.toHaveProperty('componentLifecycle');
    if (!second) throw new Error('Invalid test component');
    const node = newNodeFromLibrary({ entryId: 'plc', version: 2, name: pin.name, snapshot: second }, { x: 0, y: 0 }, () => 'copy');
    expect(node.data.componentLibrary?.version).toBe(2);
    expect(node.data.componentLifecycle).toEqual({ manufacturer: 'Example Controls', endOfLife: '2030-01-02' });
    expect(node.data.componentLifecycleRevision).toBeUndefined();
  });

  it('applies individual lifecycle fields without overwriting local values and tracks each field baseline', () => {
    const snapshots = new Map([
      [1, captureLibraryComponent('hardware', { ...source, componentLifecycle: { supportEnd: '2029-03-04' } })],
      [2, captureLibraryComponent('hardware', { ...source, componentLifecycle: { manufacturer: 'Example Controls', supportEnd: '2030-02-02', endOfLife: '2030-05-01' } })],
      [3, captureLibraryComponent('hardware', { ...source, componentLifecycle: { supportEnd: '2030-02-02', endOfLife: '2030-05-01' } })],
    ]);
    const product: NodeData = { ...source, componentLibrary: pin, componentLifecycle: { supportEnd: '2031-01-01' }, componentLifecycleRevision: 1 };
    const preview = planLibraryLifecycle(product, pin, snapshots, 2);
    expect(preview.revisions.map(({ id }) => id)).toEqual(['manufacturer', 'endOfLife']);
    expect(preview.manual).toEqual([{ field: 'supportEnd', before: '2029-03-04', after: '2030-02-02', local: '2031-01-01' }]);
    const update = applyLibraryRevisions(product, pin, preview.revisions.filter(({ id }) => id === 'manufacturer'), 2);
    const updated = preserveLibraryUpdates(product, update);
    expect(updated.componentLifecycle).toEqual({ manufacturer: 'Example Controls', supportEnd: '2031-01-01' });
    expect(updated.componentLifecycleRevision).toBe(2);
    expect(updated.componentLibrary?.reviewNotices).toEqual([]);
    const updatedPin = updated.componentLibrary;
    if (!updatedPin) throw new Error('Missing library reference');
    expect(libraryRevisionFloor(updatedPin)).toBe(2);
    expect(planLibraryLifecycle(updated, updatedPin, snapshots, 2).revisions.map(({ id }) => id)).toEqual(['endOfLife']);
    const next = planLibraryLifecycle(updated, updatedPin, snapshots, 3);
    const removed = applyLibraryRevisions(updated, updatedPin, next.revisions.filter(({ id }) => id === 'manufacturer'), 3);
    expect(removed.componentLifecycle).toEqual({ supportEnd: '2031-01-01' });
  });

  it('preserves a cleared lifecycle when an older editor saves an unrelated field', () => {
    const stale: NodeData = { label: 'Local edit', componentLifecycle: { manufacturer: 'Example Controls' }, componentLifecycleRevision: 1 };
    const cleared = lifecyclePatch({}, 2);
    const merged = preserveLibraryUpdates(stale, cleared);
    expect(merged).toMatchObject({ label: 'Local edit', componentLifecycle: undefined, componentLifecycleRevision: 2 });
    expect(preserveLibraryUpdates(merged, stale)).toBe(merged);
  });
});
