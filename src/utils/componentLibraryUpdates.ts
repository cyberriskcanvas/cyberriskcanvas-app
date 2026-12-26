import type { DiagramNode, LibraryCollection, NodeData } from '@/types';
import { libraryRecordId, libraryVersion, newNodeFromLibrary, type LibraryComponentSnapshot } from './componentLibrary';
import { componentLifecycleRevision, type LifecycleField } from './componentLifecycle';
import { formatSbomDeploymentKey } from './sbomArchitecture';

export const libraryCollections = ['assets', 'threats', 'measures', 'securityTests'] as const;
const metadataFields = ['label', 'componentType', 'description', 'version', 'sbomReferences'] as const;
const definitionFields = ['name', 'title', 'category', 'description', 'bsiCode', 'confidentiality', 'integrity', 'availability', 'stride', 'cweId',
  'precondition', 'testSteps', 'expectedResult', 'threatId', 'requirementId', 'securityTestIds', 'draft', 'source'] as const;
type LibraryItem = { id: string; name?: string; title?: string };
export type LibraryFieldChange = {
  field: typeof metadataFields[number] | typeof definitionFields[number] | LifecycleField;
  before: string;
  after: string;
  local?: string;
};
export type LibraryUpdateDifference = {
  collection: LibraryCollection;
  id: string;
  title: string;
  kind: 'new' | 'changed' | 'removed' | 'local-match';
  fields?: LibraryFieldChange[];
};

export function libraryUsage(data: Pick<NodeData, 'componentLibrary'>) {
  const pin = data.componentLibrary;
  return pin && libraryRecordId(pin.entryId) && libraryVersion(pin.version) ? pin : undefined;
}

export function additionsThrough(pin: NonNullable<NodeData['componentLibrary']>) {
  return libraryVersion(pin.additionsThrough) ? Math.max(pin.version, pin.additionsThrough) : pin.version;
}

export const libraryItemTitle = ({ name, title }: LibraryItem) => typeof name === 'string' ? name : typeof title === 'string' ? title : '';
export const libraryTitleKey = (row: LibraryItem) => libraryItemTitle(row).normalize('NFKC').trim().toLowerCase();
export const formatLibraryValue = (value: unknown) => Array.isArray(value) ? value.map((item, index) => `${index + 1}. ${item}`).join('\n') : String(value ?? '');
const titlesById = (rows: LibraryItem[] = []) => new Map(rows.map((row) => [row.id, libraryTitleKey(row)]));
function groupByTitle(rows: LibraryItem[]) {
  const grouped = new Map<string, LibraryItem[]>();
  for (const row of rows) {
    const key = libraryTitleKey(row);
    const group = grouped.get(key);
    if (group) group.push(row);
    else grouped.set(key, [row]);
  }
  return grouped;
}

function referenceTitles(snapshot: LibraryComponentSnapshot) {
  return { threats: titlesById(snapshot.data.threats), tests: titlesById(snapshot.data.securityTests) };
}

function definition(row: LibraryItem, references: ReturnType<typeof referenceTitles>): Record<string, unknown> {
  const data = { ...row } as Record<string, unknown>;
  if (typeof data.threatId === 'string') data.threatId = references.threats.get(data.threatId);
  if (Array.isArray(data.securityTestIds)) {
    data.securityTestIds = data.securityTestIds.map((id) => references.tests.get(id)).sort();
  }
  return data;
}

function fieldChanges(fields: readonly LibraryFieldChange['field'][], before: Record<string, unknown>, after: Record<string, unknown>) {
  return fields.flatMap((field): LibraryFieldChange[] => {
    const oldValue = formatLibraryValue(before[field]);
    const newValue = formatLibraryValue(after[field]);
    return oldValue === newValue ? [] : [{ field, before: oldValue, after: newValue }];
  });
}

/** Pair rows by source ID first, then by a unique name when a revision came from another product. */
export function compareLibraryUpdate(before: LibraryComponentSnapshot, after: LibraryComponentSnapshot, current: NodeData) {
  const differences: LibraryUpdateDifference[] = [];
  const oldReferences = referenceTitles(before);
  const newReferences = referenceTitles(after);
  for (const collection of libraryCollections) {
    const oldRows: LibraryItem[] = before.data[collection] ?? [];
    const newRows: LibraryItem[] = after.data[collection] ?? [];
    const currentRows: LibraryItem[] = Array.isArray(current[collection]) ? current[collection] : [];
    const oldById = new Map(oldRows.map((row) => [row.id, row]));
    const oldByName = groupByTitle(oldRows);
    const newByName = groupByTitle(newRows);
    const currentNames = new Set(currentRows.filter((row) => typeof row?.name === 'string' || typeof row?.title === 'string').map(libraryTitleKey));
    const paired = new Set<string>();
    const matched = new Map(newRows.flatMap((row) => {
      const previous = oldById.get(row.id);
      if (!previous) return [];
      paired.add(previous.id);
      return [[row.id, previous]];
    }));
    for (const row of newRows) {
      const title = libraryItemTitle(row);
      const key = libraryTitleKey(row);
      const candidates = oldByName.get(key) ?? [];
      const uniqueTitle = newByName.get(key)?.length === 1;
      const previous = matched.get(row.id) ?? (uniqueTitle && candidates.length === 1 && !paired.has(candidates[0].id) ? candidates[0] : undefined);
      if (previous) {
        paired.add(previous.id);
        const fields = fieldChanges(definitionFields, definition(previous, oldReferences), definition(row, newReferences));
        if (fields.length) differences.push({ collection, id: row.id, title, kind: 'changed', fields });
      } else {
        const collision = candidates.length > 0 || !uniqueTitle || currentNames.has(key);
        differences.push({ collection, id: row.id, title, kind: collision ? 'local-match' : 'new' });
      }
    }
    for (const row of oldRows) {
      if (!paired.has(row.id)) differences.push({ collection, id: row.id, title: libraryItemTitle(row), kind: 'removed' });
    }
  }
  return { differences, metadata: fieldChanges(metadataFields,
    { ...before.data, sbomReferences: before.sbomReferences?.map(formatSbomDeploymentKey) ?? [] },
    { ...after.data, sbomReferences: after.sbomReferences?.map(formatSbomDeploymentKey) ?? [] }) };
}

export function prepareLibraryAdditions(after: LibraryComponentSnapshot, current: NodeData, preview: ReturnType<typeof compareLibraryUpdate>,
  pin: NonNullable<NodeData['componentLibrary']>, version: number, nextId: () => string): Partial<NodeData> {
  const picked = new Set(preview.differences.filter(({ kind }) => kind === 'new').map(({ collection, id }) => JSON.stringify([collection, id])));
  const included = (collection: LibraryCollection, id: string) => picked.has(JSON.stringify([collection, id]));
  const data = {
    ...after.data, label: current.label,
    assets: after.data.assets?.filter(({ id }) => included('assets', id)),
    threats: after.data.threats?.filter(({ id }) => included('threats', id)),
    measures: after.data.measures?.filter(({ id }) => included('measures', id)),
    securityTests: after.data.securityTests?.filter(({ id }) => included('securityTests', id)).map((test) => ({ ...test, targetComponent: current.label })),
  };
  const { data: copied } = newNodeFromLibrary({ entryId: pin.entryId, name: pin.name, version, snapshot: { nodeType: after.nodeType, data } }, { x: 0, y: 0 }, nextId);
  const addedIn = { ...pin.addedIn };
  for (const collection of libraryCollections) {
    const rows = copied[collection] ?? [];
    if (rows.length) addedIn[collection] = { ...addedIn[collection], ...Object.fromEntries(rows.map(({ id }) => [id, version])) };
  }
  return { componentLibrary: { ...pin, additionsThrough: version, addedIn },
    assets: copied.assets, threats: copied.threats, measures: copied.measures, securityTests: copied.securityTests };
}

export function preserveLibraryUpdates(incoming: NodeData, saved: Partial<NodeData>): NodeData {
  const lifecycleRevision = componentLifecycleRevision(saved);
  const withLifecycle = lifecycleRevision > componentLifecycleRevision(incoming)
    ? { ...incoming, componentLifecycle: saved.componentLifecycle, componentLifecycleRevision: lifecycleRevision } : incoming;
  const fresh = libraryUsage(saved);
  const stale = libraryUsage(incoming);
  if (!fresh || !stale || fresh.entryId !== stale.entryId) return withLifecycle;
  const prior = additionsThrough(stale);
  const revision = stale.updateRevision ?? 0;
  if (additionsThrough(fresh) <= prior && (fresh.updateRevision ?? 0) <= revision) return withLifecycle;
  const addedIn = fresh.addedIn;
  const updated = fresh.updated;
  function merge<T extends { id: string }>(collection: LibraryCollection, rows: T[] | undefined, additions: T[] | undefined) {
    const existing = new Set(rows?.map(({ id }) => id));
    const missing = additions?.filter(({ id }) => (addedIn?.[collection]?.[id] ?? 0) > prior && !existing.has(id));
    const savedById = new Map(additions?.map((row) => [row.id, row]));
    const patched = rows?.map((row) => {
      const record = savedById.get(row.id);
      const fields = updated?.[collection]?.[row.id]?.fields;
      if (!record || !fields) return row;
      const values = Object.entries(fields).filter(([, changedAt]) => changedAt > revision)
        .map(([field]) => [field, record[field as keyof T]]);
      return values.length ? { ...row, ...Object.fromEntries(values) } : row;
    });
    return missing?.length ? [...(patched ?? []), ...missing] : patched;
  }
  return { ...withLifecycle, componentLibrary: fresh,
    assets: merge('assets', incoming.assets, saved.assets),
    threats: merge('threats', incoming.threats, saved.threats),
    measures: merge('measures', incoming.measures, saved.measures),
    securityTests: merge('securityTests', incoming.securityTests, saved.securityTests),
  };
}

export function preserveCanvasLibraryUpdates(incoming: DiagramNode[], saved: DiagramNode[]) {
  const byId = new Map(saved.map(({ id, data }) => [id, data]));
  return incoming.map((node) => {
    const previous = byId.get(node.id);
    if (!previous) return node;
    const data = preserveLibraryUpdates(node.data, previous);
    return data === node.data ? node : { ...node, data };
  });
}

export function libraryUpdatePayload(patch: Partial<NodeData>) {
  const addedIn = patch.componentLibrary?.addedIn;
  const updated = patch.componentLibrary?.updated;
  return { componentLibrary: patch.componentLibrary,
    componentLifecycle: patch.componentLifecycle, componentLifecycleRevision: patch.componentLifecycleRevision,
    assets: patch.assets?.filter(({ id }) => addedIn?.assets?.[id] || updated?.assets?.[id]),
    threats: patch.threats?.filter(({ id }) => addedIn?.threats?.[id] || updated?.threats?.[id]),
    measures: patch.measures?.filter(({ id }) => addedIn?.measures?.[id] || updated?.measures?.[id]),
    securityTests: patch.securityTests?.filter(({ id }) => addedIn?.securityTests?.[id] || updated?.securityTests?.[id]),
  };
}
