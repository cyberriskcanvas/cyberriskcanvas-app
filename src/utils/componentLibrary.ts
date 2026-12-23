import { ALL_REQUIREMENTS } from '@/data/iec62443';
import type { Asset, DiagramNode, HardwareComponentType, Measure, NodeData, SecurityTest, SoftwareComponentType, Threat } from '@/types';
import { parseSecurityTests } from './securityTestEdits';
import { readComponentLifecycle } from './componentLifecycle';
import type { LibraryRequirement } from './componentLibraryRequirements';

export type LibraryNodeType = 'hardware' | 'software';
export type LibraryComponentSnapshot = { nodeType: LibraryNodeType; data: Pick<NodeData, 'label' | 'componentType' | 'description' | 'version' |
  'assets' | 'threats' | 'measures' | 'securityTests' | 'componentLifecycle'>; requirements?: LibraryRequirement[]; sbomReferences?: string[] };
export type ComponentLibraryEntrySummary = { id: string; name: string; nodeType: LibraryNodeType; latestVersion: number; versions: number[] };
export type ComponentLibrarySelection = { entryId: string; version: number; name: string; snapshot: LibraryComponentSnapshot };

const hardware: HardwareComponentType[] = ['ecu', 'sensor', 'actuator', 'gateway', 'hsm', 'obd', 'telematics', 'plc', 'hmi', 'historian', 'rtu', 'custom'];
const software: SoftwareComponentType[] = ['os', 'firmware', 'application', 'library', 'network_service', 'bootloader', 'custom'];
const assetCategories = new Set(['financial', 'operational', 'privacy', 'safety', 'other', 'data', 'functional', 'security']);
const strides = new Set(['S', 'T', 'R', 'I', 'D', 'E']);
const standardIds = new Set(ALL_REQUIREMENTS.map(({ id }) => id));
export const libraryNameLimit = 120;
export const librarySnapshotLimit = 500000;

export function libraryRecordId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 && !value.includes('\0');
}

export function libraryVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 2147483647;
}

export function libraryName(value: unknown) {
  return typeof value === 'string' && value.trim() && value.length <= libraryNameLimit && !value.includes('\0') ? value.trim() : null;
}

function cleanText(value: unknown, limit = 10000) {
  return typeof value === 'string' && value.length <= limit && !value.includes('\0') ? value : undefined;
}

function protectionNeed(value: unknown) {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 ? value : undefined;
}

function candidates<T extends { id: string }>(value: T[] | undefined): T[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.filter((row) => {
    if (!row || !libraryRecordId(row.id) || ids.has(row.id)) return false;
    ids.add(row.id);
    return true;
  });
}

export function captureLibraryComponent(nodeType: unknown, value: unknown): LibraryComponentSnapshot | null {
  if ((nodeType !== 'hardware' && nodeType !== 'software') || !value || typeof value !== 'object') return null;
  const data = value as NodeData;
  const label = cleanText(data.label, 1000)?.trim();
  if (!label) return null;
  const componentType = (nodeType === 'hardware' ? hardware : software).find((type) => type === data.componentType) ?? 'custom';
  const assets = candidates(data.assets).flatMap((asset): Asset[] => {
    const name = cleanText(asset.name, 1000);
    if (!name?.trim() || !assetCategories.has(asset.category)) return [];
    return [{ id: asset.id, name, category: asset.category, description: cleanText(asset.description), bsiCode: cleanText(asset.bsiCode, 100),
      confidentiality: protectionNeed(asset.confidentiality), integrity: protectionNeed(asset.integrity), availability: protectionNeed(asset.availability),
      ...(asset.draft === true && { draft: true }) }];
  });
  const threats = candidates(data.threats).flatMap((threat): Threat[] => {
    const name = cleanText(threat.name, 1000);
    return name?.trim() && strides.has(threat.stride) ? [{ id: threat.id, name, stride: threat.stride, description: cleanText(threat.description),
      cweId: cleanText(threat.cweId, 100), source: 'template', draft: true }] : [];
  });
  const threatIds = new Set(threats.map(({ id }) => id));
  const securityTests = candidates(data.securityTests).flatMap((test): SecurityTest[] => {
    const [definition] = parseSecurityTests([{ ...test, status: 'untested', ciSource: undefined }]) ?? [];
    return definition ? [{ ...definition, targetComponent: label, threatId: definition.threatId && threatIds.has(definition.threatId) ? definition.threatId : undefined,
      requirementId: definition.requirementId && standardIds.has(definition.requirementId) ? definition.requirementId : undefined }] : [];
  });
  const testIds = new Set(securityTests.map(({ id }) => id));
  const measures = candidates(data.measures).flatMap((measure): Measure[] => {
    const title = cleanText(measure.title, 1000);
    if (!title?.trim() || measure.riskAccepted || measure.status === 'risk-accepted') return [];
    const links = Array.isArray(measure.securityTestIds) ? [...new Set(measure.securityTestIds.filter((id) => testIds.has(id)))] : [];
    return [{ id: measure.id, title, description: cleanText(measure.description), cweId: cleanText(measure.cweId, 100), status: 'open',
      securityTestIds: links }];
  });
  const lifecycle = readComponentLifecycle(data.componentLifecycle);
  const snapshot = { nodeType, data: { label, componentType, description: cleanText(data.description), version: cleanText(data.version, 200),
    ...(Object.keys(lifecycle).length > 0 && { componentLifecycle: lifecycle }),
    assets, threats, measures, securityTests } } satisfies LibraryComponentSnapshot;
  return JSON.stringify(snapshot).length <= librarySnapshotLimit ? snapshot : null;
}

export function newNodeFromLibrary(selection: ComponentLibrarySelection, position: DiagramNode['position'], nextId: () => string): DiagramNode {
  const { entryId, version, name, snapshot: { nodeType, data, requirements } } = selection;
  const threats = new Map((data.threats ?? []).map((threat) => [threat.id, { ...threat, id: nextId() }]));
  const tests = new Map((data.securityTests ?? []).map((test) => [test.id, { ...test, id: nextId(), testSteps: [...test.testSteps],
    threatId: test.threatId ? threats.get(test.threatId)?.id : undefined }]));
  const linkedTestIds = new Set(requirements?.flatMap(({ testIds }) => testIds));
  const requirementTests = Object.fromEntries([...tests].filter(([id]) => linkedTestIds.has(id)).map(([id, test]) => [id, test.id]));
  return { id: nextId(), type: nodeType, position, data: { ...data,
    componentLibrary: { entryId, version, name, ...(requirements?.length && { requirementTests }) },
    assets: data.assets?.map((asset) => ({ ...asset, id: nextId() })), threats: [...threats.values()], securityTests: [...tests.values()],
    measures: data.measures?.map((measure) => ({ ...measure, id: nextId(),
      securityTestIds: measure.securityTestIds?.flatMap((id) => {
        const test = tests.get(id);
        return test ? [test.id] : [];
      }) })),
  } };
}
