import { asRecord, promptText } from './aiSuggestions';
import { sanitizeOperatingProfile, sanitizeZoneOverride } from './protectionProfile';
import { zonesOf } from '@/utils/modelCheck';
import type { DiagramEdge, DiagramNode } from '@/types';

export const architectureAreas = ['components', 'interfaces', 'assumptions'] as const;
export type ArchitecturePoint = { area: (typeof architectureAreas)[number]; observation: string; nextStep: string; sources: string[] };

export function architectureContext(name: unknown, nodes: DiagramNode[], edges: DiagramEdge[], rawProfile: unknown) {
  const relevant = nodes.filter((node) => node && typeof node.id === 'string' && asRecord(node.data)
    && (node.type === 'hardware' || node.type === 'software' || node.type === 'boundary'))
    .sort((a, b) => a.id.localeCompare(b.id));
  const components = relevant.filter((node) => node.type !== 'boundary');
  const boundaries = relevant.filter((node) => node.type === 'boundary');
  const zones = zonesOf(relevant);
  const componentRefs = new Map(components.map((node, i) => [node.id, `C${i + 1}`]));
  const zoneRefs = new Map(boundaries.map((node, i) => [node.id, `Z${i + 1}`]));
  const interfaces = edges.filter((edge) => edge && typeof edge.id === 'string' && componentRefs.has(edge.source) && componentRefs.has(edge.target))
    .sort((a, b) => a.id.localeCompare(b.id));
  const profile = sanitizeOperatingProfile(rawProfile);
  return {
    targets: {
      nodes: Object.fromEntries([...componentRefs, ...zoneRefs].map(([id, ref]) => [ref, id])),
      edges: Object.fromEntries(interfaces.map((edge, i) => [`L${i + 1}`, edge.id])),
    },
    facts: {
      diagram: { ref: 'D', name: promptText(name) },
      operatingEnvironment: { ref: 'P', preset: profile?.preset ?? null, assumptions: profile?.assumptions ?? [],
        documentedAssumptions: profile?.customAssumptions.length ?? 0 },
      components: components.map(({ id, type, data }) => ({
        ref: componentRefs.get(id)!, label: promptText(data.label), type,
        componentType: promptText(data.componentType), description: promptText(data.description, 400),
        scope: promptText(data.scope), zone: zoneRefs.get(zones.get(id) ?? '') ?? null,
      })),
      zones: boundaries.map(({ id, data }) => {
        const profile = sanitizeZoneOverride(data.zoneProfile);
        return { ref: zoneRefs.get(id)!, label: promptText(data.label), type: promptText(data.boundaryType),
          preset: profile?.preset ?? null, assumptions: profile?.assumptions ?? [] };
      }),
      interfaces: interfaces.map((edge, i) => ({
        ref: `L${i + 1}`, source: componentRefs.get(edge.source)!, target: componentRefs.get(edge.target)!,
        protocol: promptText(edge.data?.protocol, 80), port: typeof edge.data?.port === 'number' ? edge.data.port : null,
        encrypted: typeof edge.data?.encrypted === 'boolean' ? edge.data.encrypted : null,
        description: promptText(edge.data?.description, 400),
      })),
    },
  };
}

export function readArchitecturePoint(raw: unknown, allowedSources: ReadonlySet<string>): ArchitecturePoint | null {
  const item = asRecord(raw);
  if (!item || !Array.isArray(item.sources) || !item.sources.length ||
    item.sources.length > 10 || item.sources.some((source: unknown) => typeof source !== 'string' || !allowedSources.has(source))) return null;
  const area = architectureAreas.find((area) => area === item.area);
  const observation = promptText(item.observation, 800);
  const nextStep = promptText(item.nextStep, 800);
  return area && observation && nextStep ? { area, observation, nextStep, sources: [...new Set<string>(item.sources)] } : null;
}
