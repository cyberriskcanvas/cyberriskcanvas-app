import { describe, expect, it } from 'vitest';
import type { NodeData } from '@/types';
import { captureLibraryComponent, type LibraryComponentSnapshot } from '../componentLibrary';
import { compareLibraryUpdate, prepareLibraryAdditions, preserveLibraryAdditions } from '../componentLibraryUpdates';

const pin = { entryId: 'plc', version: 1, name: 'Controller' };
const originalTest = { id: 'existing-test', title: 'Log in', targetComponent: 'Controller', precondition: '', testSteps: ['Log in'],
  expectedResult: 'Access granted', source: 'manual', status: 'passed' };

function snapshot(data: unknown): LibraryComponentSnapshot {
  const captured = captureLibraryComponent('hardware', data);
  if (!captured) throw new Error('Invalid test fixture');
  return captured;
}

const before = snapshot({ label: 'Controller', componentType: 'plc',
  assets: [{ id: 'asset-1', name: 'Configuration', category: 'data', integrity: 4 }, { id: 'asset-2', name: 'Logs', category: 'data' }],
  securityTests: [originalTest],
});
const after = snapshot({ label: 'Controller revised', componentType: 'plc',
  assets: [{ id: 'other-id', name: 'Configuration', category: 'data', integrity: 5 }, { id: 'asset-3', name: 'Commands', category: 'data' }],
  threats: [{ id: 'threat', name: 'Command tampering', stride: 'T' }],
  securityTests: [{ ...originalTest, id: 'imported-test' }, { ...originalTest, id: 'new-test', title: 'Check commands', threatId: 'threat' }],
  measures: [{ id: 'measure', title: 'Validate commands', status: 'done', securityTestIds: ['new-test', 'imported-test'] }],
});

const product: NodeData = { label: 'Installed controller', componentType: 'plc', componentLibrary: pin,
  assets: [{ id: 'local-asset', name: 'Configuration', category: 'data', integrity: 3 }],
  securityTests: [{ ...originalTest, id: 'local-test', source: 'manual', status: 'passed' }],
};

function additionsFor(current = product) {
  let id = 0;
  return prepareLibraryAdditions(after, current, compareLibraryUpdate(before, after, current), pin, 2, () => String(++id));
}

describe('updates to component library copies', () => {
  it('distinguishes renamed source IDs, changed definitions, additions and removals', () => {
    const comparison = compareLibraryUpdate(before, after, product);
    expect(comparison.metadata).toEqual([{ field: 'label', before: 'Controller', after: 'Controller revised' }]);
    expect(comparison.differences[0].fields).toEqual([{ field: 'integrity', before: '4', after: '5' }]);
    expect(comparison.differences.map(({ title, kind }) => [title, kind])).toEqual([
      ['Configuration', 'changed'], ['Commands', 'new'], ['Logs', 'removed'],
      ['Command tampering', 'new'], ['Validate commands', 'new'], ['Check commands', 'new'],
    ]);
    const localNameMatch = { ...product, assets: [...(product.assets ?? []), { id: 'commands-local', name: 'COMMANDS', category: 'data' as const }] };
    expect(compareLibraryUpdate(before, after, localNameMatch).differences).toContainEqual({
      collection: 'assets', id: 'asset-3', title: 'Commands', kind: 'local-match',
    });
  });

  it('adds fresh linked definitions while preserving existing product records and results', () => {
    const patch = additionsFor();
    const updated = preserveLibraryAdditions(product, patch);
    expect(updated.componentLibrary).toMatchObject({ version: 1, additionsThrough: 2 });
    expect(updated.label).toBe('Installed controller');
    expect(updated.assets?.[0]).toBe(product.assets?.[0]);
    expect(updated.securityTests?.[0]).toBe(product.securityTests?.[0]);
    expect(updated.securityTests?.[1]).toMatchObject({ status: 'untested', threatId: updated.threats?.[0].id, targetComponent: product.label });
    expect(updated.measures?.[0].securityTestIds).toEqual([updated.securityTests?.[1].id]);
    expect(preserveLibraryAdditions(updated, patch)).toBe(updated);
  });

  it('recovers new records from a stale canvas save and respects deletions after the update', () => {
    const updated = preserveLibraryAdditions(product, additionsFor());
    const stale = { ...product, assets: [{ id: 'local-asset', name: 'Locally renamed', category: 'data' as const }] };
    expect(preserveLibraryAdditions(stale, updated).assets?.map(({ name }) => name)).toEqual(['Locally renamed', 'Commands']);
    const deleted = { ...updated, assets: product.assets };
    expect(preserveLibraryAdditions(deleted, updated)).toBe(deleted);
  });
});
