import { describe, expect, it } from 'vitest';
import type { NodeData } from '@/types';
import { captureLibraryComponent } from '../componentLibrary';
import { applyLibraryRevisions, libraryRevisionFloor, planLibraryRevisions } from '../componentLibraryRevisions';
import { preserveLibraryUpdates } from '../componentLibraryUpdates';
import { securityTestsRevision } from '../securityTestEdits';

const pin = { entryId: 'plc', version: 1, name: 'Controller' };
const test = { id: 'template-test', title: 'Verify access', targetComponent: 'Controller', precondition: '', testSteps: ['Log in'],
  expectedResult: 'Access granted', source: 'manual' as const, status: 'passed' as const };
const original = {
  label: 'Controller', componentType: 'plc',
  assets: [{ id: 'template-asset', name: 'Commands', category: 'data', integrity: 3, description: 'Signed commands' }],
  threats: [{ id: 'template-threat', name: 'Command tampering', stride: 'T', description: 'Original' }],
  measures: [{ id: 'template-measure', title: 'Validate commands', status: 'open', description: 'Check signature' }],
  securityTests: [test],
};
const second = { ...original,
  assets: [{ ...original.assets[0], integrity: 4, description: 'Check origin' }],
  threats: [{ ...original.threats[0], name: 'Controller command tampering', description: 'Updated' }],
  measures: [{ ...original.measures[0], description: 'Check origin and signature' }],
  securityTests: [{ ...test, testSteps: ['Run command', 'Check signature'] }],
};
const third = { ...second, threats: [{ ...second.threats[0], description: 'Updated again' }] };
const snapshots = new Map([original, second, third].map((data, i) => [i + 1, captureLibraryComponent('hardware', data)]));
const product: NodeData = { label: 'Installed controller', componentLibrary: pin,
  assets: [{ id: 'asset', name: 'Commands', category: 'data', integrity: 3, description: 'Local note' }],
  threats: [{ id: 'threat', name: 'Command tampering', stride: 'T', source: 'template', description: 'Original' }],
  risks: [{ id: 'risk', threatId: 'threat', assetIds: ['asset'], likelihood: 3, impact: 4, level: 'high', status: 'open', acceptedBy: 'Owner' }],
  measures: [{ id: 'measure', title: 'Validate commands', status: 'mitigated', description: 'Check signature', riskId: 'risk', securityTestIds: ['test'],
    owner: 'Owner', evidenceFiles: [{ id: 'evidence', name: 'Evidence' }] }],
  securityTests: [{ ...test, id: 'test', threatId: 'threat' }],
};

describe('selected component library revisions', () => {
  it('updates chosen portable fields and keeps local content, IDs, links and history', () => {
    const changes = planLibraryRevisions(product, pin, snapshots, 2);
    expect(changes.find(({ id }) => id === 'asset')?.fields).toEqual([{ field: 'integrity', before: '3', after: '4' }]);
    const patch = applyLibraryRevisions(product, pin, changes.filter(({ id }) => id === 'asset' || id === 'measure'), 2);
    const updated = { ...product, ...patch };
    expect(updated.assets?.[0]).toMatchObject({ id: 'asset', integrity: 4, description: 'Local note' });
    expect(updated.threats?.[0]).toBe(product.threats?.[0]);
    expect(updated.risks).toBe(product.risks);
    expect(updated.measures?.[0]).toMatchObject({ id: 'measure', description: 'Check origin and signature', status: 'mitigated',
      riskId: 'risk', owner: 'Owner', evidenceFiles: product.measures?.[0].evidenceFiles });
    expect(updated.securityTests?.[0]).toMatchObject({ id: 'test', status: 'untested', threatId: 'threat' });
    expect(updated.componentLibrary?.reviewNotices?.map(({ kind, id }) => [kind, id])).toEqual([['risk', 'risk'], ['measure', 'measure'], ['test', 'test']]);
    expect(updated.componentLibrary?.reviewNotices?.at(-1)?.previousStatus).toBe('passed');
  });

  it('allows another selection from the same version and carries renamed rows forward', () => {
    const changes = planLibraryRevisions(product, pin, snapshots, 2);
    const patch = applyLibraryRevisions(product, pin, changes.filter(({ id }) => id === 'threat'), 2);
    const updated = { ...product, ...patch };
    if (!updated.componentLibrary) throw new Error('Missing library reference');
    expect(libraryRevisionFloor(updated.componentLibrary)).toBe(2);
    expect(planLibraryRevisions(updated, updated.componentLibrary, snapshots, 2).some(({ id }) => id === 'test')).toBe(true);
    expect(planLibraryRevisions(updated, updated.componentLibrary, snapshots, 3).find(({ id }) => id === 'threat')?.fields)
      .toEqual([{ field: 'description', before: 'Updated', after: 'Updated again' }]);
  });

  it('keeps test definitions linked to CI for manual review and rejects ambiguous matches', () => {
    const duplicate = { ...product, assets: [...(product.assets ?? []), { id: 'duplicate', name: 'Commands', category: 'data' as const }],
      securityTests: [{ ...test, id: 'test', ciSource: 'sast' as const }] };
    const revisions = planLibraryRevisions(duplicate, pin, snapshots, 2);
    expect(revisions.map(({ collection }) => collection)).toEqual(['threats', 'measures']);
    const patch = applyLibraryRevisions(duplicate, pin, revisions, 2);
    expect(patch.securityTests?.[0]).toMatchObject({ id: 'test', ciSource: 'sast', status: 'passed' });
  });

  it('preserves selected changes and test resets when an older canvas saves unrelated edits', () => {
    const revisions = planLibraryRevisions(product, pin, snapshots, 2);
    const patched = applyLibraryRevisions(product, pin, revisions, 2);
    const stale = { ...product, label: 'New local label', assets: product.assets?.map((row) => ({ ...row, description: 'Edited locally' })) };
    const merged = preserveLibraryUpdates(stale, patched);
    expect(merged.label).toBe('New local label');
    expect(merged.assets?.[0]).toMatchObject({ integrity: 4, description: 'Edited locally' });
    expect(merged.securityTests?.[0].status).toBe('untested');
    expect(merged.componentLibrary?.reviewNotices?.length).toBe(3);
    expect(preserveLibraryUpdates(merged, patched)).toBe(merged);
  });

  it('invalidates an optimistic test save even when the affected test was already untested', () => {
    const untested: NodeData = { ...product, securityTests: [{ ...test, id: 'test', threatId: 'threat', status: 'untested' }] };
    const revisions = planLibraryRevisions(untested, pin, snapshots, 2).filter(({ collection }) => collection === 'threats');
    const patch = applyLibraryRevisions(untested, pin, revisions, 2);
    expect(patch.securityTests).toEqual(untested.securityTests);
    expect(securityTestsRevision(patch.securityTests ?? [], patch.componentLibrary))
      .not.toBe(securityTestsRevision(untested.securityTests ?? [], pin));
  });
});
