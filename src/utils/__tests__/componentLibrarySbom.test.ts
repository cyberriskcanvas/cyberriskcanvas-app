import { describe, expect, it } from 'vitest';
import { captureLibraryComponent, newNodeFromLibrary } from '../componentLibrary';
import { librarySbomReferences, matchingLibrarySbomReferences } from '../componentLibrarySbom';
import { compareLibraryUpdate } from '../componentLibraryUpdates';
import { sbomDeploymentKey } from '../sbomArchitecture';

const explicit = 'pkg:npm/catalogue@1.2.0';
const versionless = 'pkg:generic/controller?target=arm';
const separate = sbomDeploymentKey(versionless, '2.1');

describe('component library SBOM references', () => {
  it('accepts versioned package URLs and rejects identities that cannot be matched across products', () => {
    expect(librarySbomReferences([explicit, explicit, separate, versionless, 'controller@2.1',
      sbomDeploymentKey(versionless, null), sbomDeploymentKey(versionless, ''), sbomDeploymentKey(versionless, '2\0.1')])).toEqual([separate, explicit]);
    expect(librarySbomReferences(undefined)).toEqual([]);
  });

  it('requires an exact identity and version in the current inventory, including versionless PURLs with separate versions', () => {
    const inventory = [{ key: explicit, version: null }, { key: versionless, version: '2.2' },
      { key: 'pkg:generic/controller?target=x86', version: '2.1' }];
    expect(matchingLibrarySbomReferences([explicit, separate], inventory)).toEqual([explicit]);
    expect(matchingLibrarySbomReferences([explicit, separate], [...inventory, { key: versionless, version: '2.1' }])).toEqual([explicit, separate]);
  });

  it('shows SBOM changes between library versions and leaves product links for explicit adoption', () => {
    const captured = captureLibraryComponent('software', { label: 'Catalogue', componentType: 'application', sbomComponentKeys: [explicit] });
    if (!captured) throw new Error('Invalid library capture');
    const after = { ...captured, sbomReferences: [separate] };
    const node = newNodeFromLibrary({ entryId: 'entry', version: 2, name: 'Catalogue', snapshot: after }, { x: 0, y: 0 }, () => 'copy');
    expect(node.data.sbomComponentKeys).toBeUndefined();
    expect(compareLibraryUpdate({ ...captured, sbomReferences: [explicit] }, after, node.data).metadata).toEqual([
      { field: 'sbomReferences', before: `1. ${explicit}`, after: `1. ${versionless} · 2.1` },
    ]);
  });
});
