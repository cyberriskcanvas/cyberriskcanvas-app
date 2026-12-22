import type { LibraryCollection, LibraryReviewNotice, NodeData } from '@/types';
import { libraryVersion, type LibraryComponentSnapshot } from './componentLibrary';
import { additionsThrough, libraryCollections, type LibraryFieldChange } from './componentLibraryUpdates';
import { componentLifecycleRevision, lifecycleFields, lifecyclePatch, readComponentLifecycle, type LifecycleField } from './componentLifecycle';

type Pin = NonNullable<NodeData['componentLibrary']>;
type Item = { id: string; name?: string; title?: string };
const editableFields = {
  assets: ['name', 'category', 'description', 'bsiCode', 'confidentiality', 'integrity', 'availability'],
  threats: ['name', 'stride', 'cweId', 'description'],
  measures: ['title', 'cweId', 'description'],
  securityTests: ['title', 'precondition', 'testSteps', 'expectedResult'],
} as const;

type ItemRevision = { key: string; collection: LibraryCollection; id: string; sourceId: string; title: string;
  fields: LibraryFieldChange[]; values: Record<string, unknown> };
type LifecycleRevision = { key: string; collection: 'componentLifecycle'; id: LifecycleField; sourceId: LifecycleField; title: string;
  fields: LibraryFieldChange[]; values: Partial<Record<LifecycleField, string | undefined>> };
export type LibraryRevision = ItemRevision | LifecycleRevision;

const titleOf = ({ name, title }: Item) => name ?? title ?? '';
const normalized = (row: Item) => titleOf(row).normalize('NFKC').trim().toLowerCase();
const sameValue = (left: unknown, right: unknown) => JSON.stringify(left ?? '') === JSON.stringify(right ?? '');
const display = (value: unknown) => Array.isArray(value) ? value.map((item, index) => `${index + 1}. ${item}`).join('\n') : String(value ?? '');

export function latestLibraryRevision(pin: Pin) {
  const revisions = [...Object.values(pin.lifecycleVersions ?? {}),
    ...Object.values(pin.updated ?? {}).flatMap((rows) => Object.values(rows).map(({ version }) => version))].filter(libraryVersion);
  return revisions.reduce((latest, version) => Math.max(latest, version), pin.version);
}

export function libraryRevisionFloor(pin: Pin) {
  return Math.max(additionsThrough(pin), latestLibraryRevision(pin));
}

export function libraryRevisionVersions(pin: Pin) {
  return [...new Set([pin.version, additionsThrough(pin),
    ...Object.values(pin.lifecycleVersions ?? {}),
    ...Object.values(pin.addedIn ?? {}).flatMap(Object.values),
    ...Object.values(pin.updated ?? {}).flatMap((rows) => Object.values(rows).map(({ version }) => version)),
  ])].filter(libraryVersion);
}

function itemsByTitle(items: Item[]) {
  const result = new Map<string, Item | null>();
  for (const item of items) {
    const title = normalized(item);
    result.set(title, result.has(title) ? null : item);
  }
  return result;
}

export function planLibraryRevisions(data: NodeData, pin: Pin, snapshots: Map<number, LibraryComponentSnapshot | null>, version: number) {
  const target = snapshots.get(version);
  const revisions: ItemRevision[] = [];
  if (!target) return revisions;
  for (const collection of libraryCollections) {
    const local: Item[] = data[collection] ?? [];
    const localNames = itemsByTitle(local);
    const targetRows: Item[] = target.data[collection] ?? [];
    const targetNames = itemsByTitle(targetRows);
    const targetIds = new Map(targetRows.map((row) => [row.id, row]));
    const originalNames = new Map<number, Map<string, Item | null>>();
    for (const item of local) {
      const adopted = pin.updated?.[collection]?.[item.id];
      const base = adopted?.version ?? pin.addedIn?.[collection]?.[item.id] ?? pin.version;
      if (base >= version || (collection === 'securityTests' && 'ciSource' in item && item.ciSource) ||
          (collection === 'measures' && ('riskAccepted' in item && item.riskAccepted || 'status' in item && item.status === 'risk-accepted'))) continue;
      const before = snapshots.get(base);
      if (!before) continue;
      const rows: Item[] = before.data[collection] ?? [];
      const title = normalized(item);
      if (!originalNames.has(base)) originalNames.set(base, itemsByTitle(rows));
      const previous = adopted?.sourceId ? rows.find(({ id }) => id === adopted.sourceId)
        : localNames.get(title) === item ? originalNames.get(base)?.get(title) : undefined;
      if (!previous) continue;
      const replacement = targetIds.get(previous.id) ?? targetNames.get(normalized(previous));
      if (!replacement) continue;
      const replacementName = normalized(replacement);
      if (replacementName !== title && localNames.has(replacementName)) continue;
      const original = previous as unknown as Record<string, unknown>;
      const next = replacement as unknown as Record<string, unknown>;
      const current = item as unknown as Record<string, unknown>;
      const fields: LibraryFieldChange[] = [];
      const values: Record<string, unknown> = {};
      for (const field of editableFields[collection]) {
        if (sameValue(original[field], next[field]) || sameValue(current[field], next[field]) || !sameValue(current[field], original[field])) continue;
        fields.push({ field, before: display(current[field]), after: display(next[field]) });
        values[field] = next[field];
      }
      if (fields.length) revisions.push({ key: `${collection}:${item.id}`, collection, id: item.id,
        sourceId: replacement.id, title: titleOf(item), fields, values });
    }
  }
  return revisions;
}

export function planLibraryLifecycle(data: NodeData, pin: Pin, snapshots: Map<number, LibraryComponentSnapshot | null>, version: number) {
  const revisions: LifecycleRevision[] = [];
  const manual: LibraryFieldChange[] = [];
  const target = snapshots.get(version);
  if (!target) return { revisions, manual };
  const current = readComponentLifecycle(data.componentLifecycle);
  for (const field of lifecycleFields) {
    const baseVersion = pin.lifecycleVersions?.[field] ?? pin.version;
    const base = snapshots.get(baseVersion);
    if (!base || baseVersion >= version) continue;
    const previous = base.data.componentLifecycle?.[field];
    const next = target.data.componentLifecycle?.[field];
    if (previous === next || current[field] === next) continue;
    if (previous !== current[field]) {
      manual.push({ field, before: previous ?? '', after: next ?? '', local: current[field] ?? '' });
      continue;
    }
    revisions.push({ key: `componentLifecycle:${field}`, collection: 'componentLifecycle', id: field, sourceId: field, title: '',
      fields: [{ field, before: current[field] ?? '', after: next ?? '' }], values: { [field]: next } });
  }
  return { revisions, manual };
}

export function libraryRevisionImpact(data: NodeData, revisions: Pick<LibraryRevision, 'collection' | 'id'>[], version: number, revision: number) {
  const idsFor = (collection: LibraryCollection) => new Set(revisions.filter((row) => row.collection === collection).map(({ id }) => id));
  const assets = idsFor('assets');
  const threats = idsFor('threats');
  const updatedTests = idsFor('securityTests');
  const measures = idsFor('measures');
  for (const measure of data.measures ?? []) {
    if (measures.has(measure.id)) for (const id of measure.securityTestIds ?? []) updatedTests.add(id);
  }
  const tests = (data.securityTests ?? []).filter(({ id, threatId }) => updatedTests.has(id) || !!threatId && threats.has(threatId));
  const testIds = new Set(tests.map(({ id }) => id));
  const testThreats = new Set(tests.map(({ threatId }) => threatId));
  const linkedMeasures = (data.measures ?? []).filter(({ id, securityTestIds }) => measures.has(id) || securityTestIds?.some((testId) => testIds.has(testId)));
  const riskIds = new Set(linkedMeasures.map(({ riskId }) => riskId));
  const risks = (data.risks ?? []).filter(({ id, threatId, assetIds }) => riskIds.has(id) || threats.has(threatId) ||
    testThreats.has(threatId) || assetIds?.some((assetId) => assets.has(assetId)));
  const affectedRiskIds = new Set(risks.map(({ id }) => id));
  const linkedMeasureIds = new Set(linkedMeasures.map(({ id }) => id));
  const affectedMeasures = (data.measures ?? []).filter(({ id, riskId }) => linkedMeasureIds.has(id) || !!riskId && affectedRiskIds.has(riskId));
  const notice = (kind: LibraryReviewNotice['kind'], id: string): LibraryReviewNotice => ({ kind, id, version, revision });
  return [...risks.map(({ id }) => notice('risk', id)), ...affectedMeasures.map(({ id }) => notice('measure', id)),
    ...tests.map(({ id, status, ciSource }): LibraryReviewNotice => ({ ...notice('test', id), ...(!ciSource && { previousStatus: status }) }))];
}

export function applyLibraryRevisions(data: NodeData, pin: Pin, changes: LibraryRevision[], version: number): Partial<NodeData> {
  const revision = (pin.updateRevision ?? 0) + 1;
  const notices = libraryRevisionImpact(data, changes, version, revision);
  const noticeKeys = new Set(notices.map(({ kind, id }) => `${kind}:${id}`));
  const byKey = new Map(changes.map((change) => [change.key, change]));
  const testNotices = new Set(notices.filter(({ kind, previousStatus }) => kind === 'test' && previousStatus !== undefined).map(({ id }) => id));
  const updated = { ...pin.updated };
  function patchRows<T extends Item>(collection: LibraryCollection, rows: T[] | undefined) {
    const history = { ...updated[collection] };
    const result = rows?.map((row) => {
      const change = byKey.get(`${collection}:${row.id}`);
      const reset = collection === 'securityTests' && testNotices.has(row.id);
      if (!change && !reset) return row;
      const fields = { ...history[row.id]?.fields };
      for (const field of Object.keys(change?.values ?? {})) fields[field] = revision;
      if (reset) fields.status = revision;
      history[row.id] = { version: change ? version : history[row.id]?.version ?? pin.addedIn?.[collection]?.[row.id] ?? pin.version,
        sourceId: change?.sourceId ?? history[row.id]?.sourceId ?? '', fields };
      return { ...row, ...change?.values, ...(reset && { status: 'untested' }) };
    });
    if (Object.keys(history).length) updated[collection] = history;
    return result;
  }
  const assets = patchRows('assets', data.assets);
  const threats = patchRows('threats', data.threats);
  const measures = patchRows('measures', data.measures);
  const securityTests = patchRows('securityTests', data.securityTests);
  const lifecycleVersions = { ...pin.lifecycleVersions };
  const lifecycleChanges = changes.filter((change) => change.collection === 'componentLifecycle');
  const lifecycle = readComponentLifecycle(data.componentLifecycle);
  for (const change of lifecycleChanges) {
    const value = change.values[change.id];
    if (value) lifecycle[change.id] = value;
    else delete lifecycle[change.id];
    lifecycleVersions[change.id] = version;
  }
  const lifecycleUpdate = lifecycleChanges.length ? lifecyclePatch(lifecycle, componentLifecycleRevision(data) + 1) : {};
  return { assets, threats, measures, securityTests, ...lifecycleUpdate,
    componentLibrary: { ...pin, updateRevision: revision, updated, ...(lifecycleChanges.length && { lifecycleVersions }),
    reviewNotices: [...(pin.reviewNotices ?? []).filter(({ kind, id }) => !noticeKeys.has(`${kind}:${id}`)), ...notices] } };
}
