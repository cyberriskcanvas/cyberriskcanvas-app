import type { DiagramNode, NodeData } from '@/types';
import type { CiLatest } from '@/lib/ciTestStatus';
import { getMeasureVerification } from './measureVerification';
import { zonesOf } from './modelCheck';

export interface SbomArchitectureComponent {
  diagramId: string;
  diagramName: string;
  componentId: string;
  name: string;
  zone: string | null;
  exposure: NodeData['exposure'];
  keys: string[];
  assets: { id: string; name: string; protectionNeed: number | null }[];
  verifiedMeasures: number;
}

function isInventoryKey(value: unknown): value is string {
  // The importer stores up to 1024 characters of a purl or a name@version key.
  return typeof value === 'string' && value.length > 0 && value.length <= 1024 && value === value.trim();
}

function needsVersion(key: string): boolean {
  // The fragment and qualifiers can contain '@'. Only the package path bears a version.
  return key.startsWith('pkg:') && !/@[^/]+$/.test(key.split(/[?#]/, 1)[0]);
}

export function sbomDeploymentKey(key: string, version: string | null): string {
  return needsVersion(key) ? JSON.stringify([key, version]) : key;
}

export function parseSbomDeploymentKey(value: unknown): { key: string; version?: string | null } | null {
  if (typeof value !== 'string' || value.length > 2300) return null;
  if (value.startsWith('["pkg:')) {
    try {
      const [key, version] = JSON.parse(value) as unknown[];
      if (isInventoryKey(key) && needsVersion(key) &&
          (version === null || (typeof version === 'string' && version.length <= 64)) &&
          sbomDeploymentKey(key, version) === value) return { key, version };
    } catch { /* Invalid persisted linkage or user input. */ }
    return null;
  }
  return isInventoryKey(value) && !needsVersion(value) ? { key: value } : null;
}

export function formatSbomDeploymentKey(value: string): string {
  const parsed = parseSbomDeploymentKey(value);
  return parsed?.version ? `${parsed.key} · ${parsed.version}` : parsed?.key ?? value;
}

export function sbomComponentKeys(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((key): key is string => !!parseSbomDeploymentKey(key)))].sort()
    : [];
}

export function setSbomComponentKey(value: unknown, key: string, linked: boolean): string[] {
  const keys = new Set(sbomComponentKeys(value));
  if (linked) keys.add(key);
  else keys.delete(key);
  return [...keys].sort();
}

export function canLinkSbomPackage(nodeType: DiagramNode['type']): boolean {
  return nodeType === 'hardware' || nodeType === 'software';
}

export function describeSbomArchitecture(
  diagrams: { id: string; name: string; nodes: unknown }[],
  ciLatest: CiLatest[] | null = null,
): SbomArchitectureComponent[] {
  return diagrams.flatMap((diagram) => {
    if (!Array.isArray(diagram.nodes)) return [];
    const nodes = (diagram.nodes as DiagramNode[]).filter((node) => node && node.data && typeof node.id === 'string');
    const zones = zonesOf(nodes);
    const labels = new Map(nodes.map((node) => [node.id, node.data.label]));
    return nodes.filter((node) => canLinkSbomPackage(node.type)).map((node) => ({
      diagramId: diagram.id, diagramName: diagram.name, componentId: node.id, name: node.data.label || node.id,
      zone: labels.get(zones.get(node.id) ?? '') ?? null, exposure: node.data.exposure,
      keys: sbomComponentKeys(node.data.sbomComponentKeys),
      assets: (node.data.assets ?? []).filter(({ draft }) => !draft).map(({ id, name, confidentiality, integrity, availability }) => {
        const ratings = [confidentiality, integrity, availability].filter((rating): rating is 1 | 2 | 3 | 4 | 5 =>
          typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 5);
        return { id, name: name || id, protectionNeed: ratings.length ? Math.max(...ratings) : null };
      }),
      verifiedMeasures: (node.data.measures ?? []).filter((measure) =>
        getMeasureVerification(measure, node.data.securityTests ?? [], ciLatest).status === 'verified').length,
    }));
  }).sort((a, b) => a.diagramName.localeCompare(b.diagramName) || a.name.localeCompare(b.name) || a.componentId.localeCompare(b.componentId));
}

export function indexSbomLocations(components: SbomArchitectureComponent[]) {
  const locations = new Map<string, SbomArchitectureComponent[]>();
  for (const component of components) {
    for (const key of component.keys) {
      const entries = locations.get(key) ?? [];
      entries.push(component);
      locations.set(key, entries);
    }
  }
  return locations;
}
