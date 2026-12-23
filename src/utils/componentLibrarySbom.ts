import { parseSbomDeploymentKey, sbomComponentKeys, sbomDeploymentKey } from './sbomArchitecture';

export function librarySbomReferences(value: unknown): string[] {
  return sbomComponentKeys(value).filter((reference) => {
    const parsed = parseSbomDeploymentKey(reference);
    // Name-only identities can refer to different packages in different products.
    return !!parsed?.key.startsWith('pkg:') && !parsed.key.includes('\0') &&
      (parsed.version === undefined || (!!parsed.version?.trim() && !parsed.version.includes('\0')));
  });
}

export function matchingLibrarySbomReferences(references: string[], inventory: ReadonlyArray<{ key: string; version: string | null }>) {
  const present = new Set(inventory.map(({ key, version }) => sbomDeploymentKey(key, version)));
  return references.filter((reference) => present.has(reference));
}
