'use server';

import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readBufferedDiagramPatches } from '@/lib/redis';
import { assertDiagramWriteAccess } from '@/lib/access';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode, LibraryReviewNotice, NodeData } from '@/types';
import { captureLibraryComponent, libraryName, libraryRecordId, librarySnapshotLimit, libraryVersion, type ComponentLibraryEntrySummary, type ComponentLibrarySelection } from '@/utils/componentLibrary';
import { additionsThrough, compareLibraryUpdate, libraryUpdatePayload, libraryUsage, prepareLibraryAdditions, preserveLibraryUpdates } from '@/utils/componentLibraryUpdates';
import { applyLibraryRevisions, latestLibraryRevision, libraryRevisionFloor, libraryRevisionImpact, libraryRevisionVersions, planLibraryLifecycle, planLibraryRevisions, type LibraryRevision } from '@/utils/componentLibraryRevisions';
import { componentLifecycleRevision, lifecyclePatch, parseComponentLifecycle, readComponentLifecycle } from '@/utils/componentLifecycle';
import { applyLibraryRequirements, captureLibraryRequirements, readLibraryRequirements, requirementHasComponent } from '@/utils/componentLibraryRequirements';
import { applyLibraryRequirementUpdates, planLibraryRequirementUpdates, requirementUpdateVersions,
  type RequirementUpdate } from '@/utils/componentLibraryRequirementUpdates';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { librarySbomReferences, matchingLibrarySbomReferences } from '@/utils/componentLibrarySbom';
import { canLinkSbomPackage, parseSbomDeploymentKey, sbomComponentKeys } from '@/utils/sbomArchitecture';

async function libraryScope(db: Prisma.TransactionClient, projectId: string, userId: string) {
  const project = await db.project.findFirst({
    where: { id: projectId, OR: [{ teamId: null, ownerId: userId }, { team: { type: 'product', members: { some: { userId } } } }] },
    select: { teamId: true },
  });
  return project ? { teamId: project.teamId, ownerId: project.teamId ? null : userId } : null;
}

export async function listComponentLibrary(projectId: string): Promise<ComponentLibraryEntrySummary[]> {
  if (!libraryRecordId(projectId)) return [];
  const { user } = await requireSession();
  const scope = await libraryScope(prisma, projectId, user.id);
  if (!scope) return [];
  const rows = await prisma.componentLibraryEntry.findMany({ where: scope, orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, nodeType: true, versions: { orderBy: { number: 'desc' }, select: { number: true } } },
  });
  return rows.flatMap(({ id, name, nodeType, versions }) => (nodeType === 'hardware' || nodeType === 'software') && versions.length
    ? [{ id, name, nodeType, latestVersion: versions[0].number, versions: versions.map(({ number }) => number) }] : []);
}

export async function getComponentLibraryVersion(projectId: string, entryId: string, number: number): Promise<ComponentLibrarySelection | null> {
  const record = await findLibraryVersion(projectId, entryId, number);
  if (!record) return null;
  const snapshot = readLibrarySnapshot(record.entry.nodeType, record.snapshot);
  return snapshot ? { entryId, version: number, name: record.entry.name, snapshot } : null;
}

export async function getComponentLibraryOverview(projectId: string, entryId: string, number: number) {
  const record = await findLibraryVersion(projectId, entryId, number);
  const snapshot = record?.snapshot;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const data = snapshot.data;
  return { lifecycle: data && typeof data === 'object' && !Array.isArray(data) ? readComponentLifecycle(data.componentLifecycle) : {},
    requirements: readLibraryRequirements(snapshot.requirements), sbomReferences: snapshotSbomReferences(snapshot) };
}

async function findLibraryVersion(projectId: string, entryId: string, number: number) {
  if (![projectId, entryId].every(libraryRecordId) || !libraryVersion(number)) return null;
  const { user } = await requireSession();
  const scope = await libraryScope(prisma, projectId, user.id);
  if (!scope) return null;
  return prisma.componentLibraryVersion.findFirst({ where: { entryId, number, entry: scope },
    select: { snapshot: true, entry: { select: { name: true, nodeType: true } } },
  });
}

function readLibrarySnapshot(nodeType: string, snapshot: Prisma.JsonValue) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const captured = captureLibraryComponent(nodeType, snapshot.data);
  const requirements = readLibraryRequirements(snapshot.requirements);
  const sbomReferences = snapshotSbomReferences(snapshot);
  return captured ? { ...captured, ...(requirements.length > 0 && { requirements }), ...(sbomReferences.length > 0 && { sbomReferences }) } : null;
}

function snapshotSbomReferences(snapshot: Prisma.JsonValue | undefined) {
  return snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? librarySbomReferences(snapshot.sbomReferences) : [];
}

async function presentSbomReferences(db: Prisma.TransactionClient, projectId: string, versionId: string, references: string[]) {
  if (!references.length) return [];
  const keys = [...new Set(references.flatMap((reference) => parseSbomDeploymentKey(reference)?.key ?? []))];
  const inventory = await db.projectSbomComponent.findMany({
    where: { projectId, versionId, key: { in: keys }, purl: { in: keys } }, select: { key: true, version: true }, distinct: ['key', 'version'],
  });
  return matchingLibrarySbomReferences(references, inventory);
}

export async function getLibrarySbomReferences(input: { projectId: string; versionId: string; entryId: string; original: number; version: number }) {
  if (!input || ![input.projectId, input.versionId, input.entryId].every(libraryRecordId) ||
      !libraryVersion(input.original) || !libraryVersion(input.version) || input.version < input.original) return null;
  const { user } = await requireSession();
  const { projectId, versionId, entryId, original, version } = input;
  const scope = await libraryScope(prisma, projectId, user.id);
  if (!scope) return null;
  const [active, entry] = await Promise.all([
    prisma.projectVersion.findFirst({ where: { id: versionId, projectId, status: 'active' }, select: { id: true } }),
    prisma.componentLibraryEntry.findFirst({
      where: { id: entryId, ...scope },
      select: { versions: { where: { number: { gte: original } }, orderBy: { number: 'desc' }, select: { number: true } } },
    }),
  ]);
  if (!active || !entry?.versions.some(({ number }) => number === version)) return null;
  const record = await prisma.componentLibraryVersion.findFirst({
    where: { entryId, number: version, entry: scope }, select: { snapshot: true },
  });
  if (!record) return null;
  const references = snapshotSbomReferences(record.snapshot);
  const present = await presentSbomReferences(prisma, projectId, versionId, references);
  return { versions: entry.versions.map(({ number }) => number), references, present };
}

type SbomReferenceResult = { status: 'saved'; keys: string[]; added: number } |
  { status: 'invalid' | 'missing' | 'version-changed' | 'package-missing' | 'unavailable' };

export async function linkLibrarySbomReferences(input: ComponentEditTarget & { entryId: string; version: number; references: string[] }) {
  if (!input || ![input.diagramId, input.versionId, input.componentId, input.entryId].every(libraryRecordId) ||
      !libraryVersion(input.version) || !Array.isArray(input.references) || !input.references.length) return { status: 'invalid' } as const;
  const references = librarySbomReferences(input.references);
  if (references.length !== new Set(input.references).size) return { status: 'invalid' } as const;
  const result = await editActiveComponent<SbomReferenceResult>(input, async (data, user, _catalogue, { tx, projectId, nodeType }) => {
    const pin = libraryUsage(data);
    if (!canLinkSbomPackage(nodeType) || !pin || pin.entryId !== input.entryId || input.version < pin.version) return { result: { status: 'unavailable' } };
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope) return { result: { status: 'unavailable' } };
    const record = await tx.componentLibraryVersion.findFirst({
      where: { entryId: pin.entryId, number: input.version, entry: { ...scope, nodeType } }, select: { snapshot: true },
    });
    const available = new Set(snapshotSbomReferences(record?.snapshot));
    if (references.some((reference) => !available.has(reference))) return { result: { status: 'unavailable' } };
    const present = await presentSbomReferences(tx, projectId, input.versionId, references);
    if (present.length !== references.length) return { result: { status: 'package-missing' } };
    const current = sbomComponentKeys(data.sbomComponentKeys);
    const keys = sbomComponentKeys([...current, ...present]);
    const added = keys.length - current.length;
    return { result: { status: 'saved', keys, added }, ...(added > 0 && { patch: { sbomComponentKeys: keys } }) };
  }, { lockProject: true });
  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('sbom-links-saved', { componentId: input.componentId, keys: result.keys });
  }
  return result;
}

export async function importLibraryRequirements(input: ComponentEditTarget & { entryId: string; version: number; templateIds: string[] }) {
  if (!input || ![input.diagramId, input.versionId, input.componentId, input.entryId].every(libraryRecordId) ||
    !libraryVersion(input.version) || !Array.isArray(input.templateIds) || !input.templateIds.length ||
    input.templateIds.length > 1000 || !input.templateIds.every(libraryRecordId)) return { status: 'invalid' } as const;
  const { user } = await requireSession();
  await assertDiagramWriteAccess(input.diagramId, user.id);
  const diagram = await prisma.diagram.findUnique({ where: { id: input.diagramId, deletedAt: null }, select: { projectId: true } });
  if (!diagram) return { status: 'unavailable' } as const;
  const { projectId } = diagram;
  return withProjectReleaseLock(projectId, async (tx) => {
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope) return { status: 'unavailable' } as const;
    const active = await tx.projectVersion.findFirst({ where: { id: input.versionId, projectId, status: 'active' },
      select: { id: true, securityRequirements: true } });
    if (!active) return { status: 'version-changed' } as const;
    const [stored] = await tx.$queryRaw<{ nodes: unknown }[]>`
      SELECT nodes FROM diagrams WHERE id = ${input.diagramId} AND "projectId" = ${projectId} AND "deletedAt" IS NULL FOR UPDATE
    `;
    if (!stored) return { status: 'unavailable' } as const;
    const buffered = (await readBufferedDiagramPatches([input.diagramId])).get(input.diagramId);
    const nodes = buffered?.nodes ?? stored.nodes;
    const node = Array.isArray(nodes) ? (nodes as DiagramNode[]).find((candidate) => candidate?.id === input.componentId) : undefined;
    if (node?.type !== 'hardware' && node?.type !== 'software') return { status: 'unavailable' } as const;
    const pin = libraryUsage(node.data);
    if (!pin || pin.entryId !== input.entryId || pin.version !== input.version) return { status: 'unavailable' } as const;
    const record = await tx.componentLibraryVersion.findFirst({
      where: { entryId: pin.entryId, number: pin.version, entry: { ...scope, nodeType: node.type } },
      select: { snapshot: true, entry: { select: { name: true } } },
    });
    const snapshot = record && readLibrarySnapshot(node.type, record.snapshot);
    if (!record || !snapshot) return { status: 'unavailable' } as const;
    const wanted = new Set(input.templateIds);
    const templates = (snapshot.requirements ?? []).filter(({ id }) => wanted.has(id));
    if (templates.length !== wanted.size) return { status: 'invalid' } as const;
    const testMap = new Map(Object.entries(pin.requirementTests ?? {}));
    const tests = new Set(node.data.securityTests?.map(({ id }) => id));
    const applied = applyLibraryRequirements(readSecurityRequirements(active.securityRequirements), templates,
      { entryId: pin.entryId, version: pin.version, name: record.entry.name },
      { diagramId: input.diagramId, componentId: input.componentId }, testMap, tests, randomUUID);
    if (!applied) return { status: 'links-limit' } as const;
    if (applied.attached) {
      await tx.projectVersion.update({ where: { id: active.id }, data: { securityRequirements: applied.requirements.map((requirement) => ({ ...requirement })) } });
    }
    return { status: 'saved', ...applied } as const;
  });
}

type RequirementSyncResult =
  | { status: 'preview'; latest: number; token: string; updates: RequirementUpdate[] }
  | ({ status: 'applied' } & ReturnType<typeof applyLibraryRequirementUpdates>)
  | { status: 'invalid' | 'unavailable' | 'preview-changed' };

export async function syncLibraryRequirements(input: ComponentEditTarget & {
  entryId: string; version: number; acceptance?: { token: string; selected: string[] };
}) {
  if (!input || ![input.diagramId, input.versionId, input.componentId, input.entryId].every(libraryRecordId) ||
      !libraryVersion(input.version)) return { status: 'invalid' } as const;
  const { acceptance } = input;
  if (acceptance !== undefined && (!acceptance || typeof acceptance.token !== 'string' || !/^[a-f0-9]{64}$/.test(acceptance.token) ||
    !Array.isArray(acceptance.selected) || acceptance.selected.length === 0 || acceptance.selected.length > 1000 ||
    !acceptance.selected.every(libraryRecordId) || new Set(acceptance.selected).size !== acceptance.selected.length)) {
    return { status: 'invalid' } as const;
  }

  return editActiveComponent<RequirementSyncResult>(input, async (data, user, rawCatalogue, { tx, projectId, nodeType }) => {
    const pin = libraryUsage(data);
    if (!pin || pin.entryId !== input.entryId || pin.version !== input.version ||
        (nodeType !== 'hardware' && nodeType !== 'software')) return { result: { status: 'unavailable' } };
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope) return { result: { status: 'unavailable' } };
    const library = { entryId: pin.entryId, entry: { ...scope, nodeType } };
    const newest = await tx.componentLibraryVersion.findFirst({
      where: library, orderBy: { number: 'desc' }, select: { number: true, snapshot: true },
    });
    if (!newest) return { result: { status: 'unavailable' } };
    const target = { diagramId: input.diagramId, componentId: input.componentId };
    const catalogue = readSecurityRequirements(rawCatalogue);
    const previous = [...new Set(catalogue.flatMap(({ librarySource, archived }) =>
      !archived && librarySource?.entryId === pin.entryId && requirementHasComponent(librarySource, target)
        ? requirementUpdateVersions(librarySource).filter((number) => number < newest.number) : []))];
    const records = previous.length ? await tx.componentLibraryVersion.findMany({
      where: { ...library, number: { in: previous } }, select: { number: true, snapshot: true },
    }) : [];
    const snapshots = new Map([...records, newest].flatMap(({ number, snapshot }) => {
      const row = readLibrarySnapshot(nodeType, snapshot);
      return row ? [[number, row] as const] : [];
    }));
    if (!snapshots.has(newest.number)) return { result: { status: 'unavailable' } };

    const updates = planLibraryRequirementUpdates(catalogue, target, pin, data, snapshots, newest.number);
    const token = createHash('sha256').update(JSON.stringify([
      input.diagramId, input.versionId, input.componentId, pin.entryId, pin.version, newest.number, updates,
    ])).digest('hex');
    if (!acceptance) return { result: { status: 'preview', latest: newest.number, token, updates } };
    const eligible = new Set(updates.filter(({ fields }) => fields.some(({ safe }) => safe)).map(({ id }) => id));
    if (acceptance.token !== token || acceptance.selected.some((id) => !eligible.has(id))) {
      return { result: { status: 'preview-changed' } };
    }
    const applied = applyLibraryRequirementUpdates(catalogue, updates, new Set(acceptance.selected), newest.number);
    await tx.projectVersion.update({ where: { id: input.versionId },
      data: { securityRequirements: applied.requirements.map((requirement) => ({ ...requirement })) } });
    return { result: { status: 'applied', ...applied } };
  }, { lockProject: true });
}

type Usage = { project: string; diagramId: string; diagram: string; componentId: string;
  component: string; version: number; additionsThrough: number; latestRevision: number };

export async function listComponentLibraryUsages(projectId: string, entryId: string): Promise<Usage[]> {
  if (![projectId, entryId].every(libraryRecordId)) return [];
  const { user } = await requireSession();
  const scope = await libraryScope(prisma, projectId, user.id);
  if (!scope || !await prisma.componentLibraryEntry.findFirst({ where: { id: entryId, ...scope }, select: { id: true } })) return [];
  const usages: Usage[] = [];
  const projectScope = scope.teamId ? { teamId: scope.teamId } : { teamId: null, ownerId: user.id };
  let after: string | undefined;
  // Diagram JSON includes unflushed canvas changes, so scan scoped working diagrams in batches.
  do {
    const diagrams = await prisma.diagram.findMany({
      where: { deletedAt: null, id: after ? { gt: after } : undefined,
        project: { ...projectScope, versions: { some: { status: 'active' } } } },
      orderBy: { id: 'asc' }, take: 100,
      select: { id: true, name: true, nodes: true, project: { select: { name: true } } },
    });
    const buffers = await readBufferedDiagramPatches(diagrams.map(({ id }) => id));
    for (const diagram of diagrams) {
      const nodes = buffers.get(diagram.id)?.nodes ?? diagram.nodes;
      if (!Array.isArray(nodes)) continue;
      for (const node of nodes as DiagramNode[]) {
        if (!node || (node.type !== 'hardware' && node.type !== 'software')) continue;
        const { id, data } = node;
        if (!libraryRecordId(id) || typeof data?.label !== 'string') continue;
        const pin = libraryUsage(data);
        if (pin?.entryId !== entryId) continue;
        usages.push({ project: diagram.project.name, diagramId: diagram.id, diagram: diagram.name,
          componentId: id, component: data.label, version: pin.version, additionsThrough: additionsThrough(pin), latestRevision: latestLibraryRevision(pin) });
      }
    }
    after = diagrams.length === 100 ? diagrams.at(-1)?.id : undefined;
  } while (after);
  return usages.sort((a, b) => a.project.localeCompare(b.project) || a.diagram.localeCompare(b.diagram) || a.component.localeCompare(b.component));
}

type UpdateResult = {
  status: 'preview'; from: number; to: number; token: string; comparison: ReturnType<typeof compareLibraryUpdate>;
  revisions: Array<Omit<LibraryRevision, 'values'>>;
  impact: ReturnType<typeof libraryRevisionImpact>;
} | { status: 'applied'; version: number; additions: Partial<NodeData>; mode: 'additions' | 'revisions' }
  | { status: 'invalid' | 'unavailable' | 'up-to-date' | 'preview-changed' };

function broadcastLibraryChange(target: ComponentEditTarget, additions: Partial<NodeData>) {
  (globalThis as { io?: Server }).io?.to(target.diagramId).emit('component-library-updated', {
    componentId: target.componentId, additions,
  });
}

export async function saveComponentLifecycle(input: ComponentEditTarget & { expectedRevision: number; lifecycle: unknown }) {
  if (!input || ![input.diagramId, input.versionId, input.componentId].every(libraryRecordId) ||
    !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || input.expectedRevision >= Number.MAX_SAFE_INTEGER) {
    return { status: 'invalid' } as const;
  }
  const lifecycle = parseComponentLifecycle(input.lifecycle);
  if (!lifecycle) return { status: 'invalid' } as const;
  type Result = { status: 'saved' | 'conflict'; updates: ReturnType<typeof libraryUpdatePayload> } | { status: 'invalid' };
  const result = await editActiveComponent<Result>(input, (data, _user, _requirements, { nodeType }) => {
    if (nodeType !== 'hardware' && nodeType !== 'software') return { result: { status: 'invalid' } };
    const revision = componentLifecycleRevision(data);
    if (JSON.stringify(readComponentLifecycle(data.componentLifecycle)) === JSON.stringify(lifecycle)) {
      return { result: { status: 'saved', updates: libraryUpdatePayload(data) } };
    }
    if (revision !== input.expectedRevision) return { result: { status: 'conflict', updates: libraryUpdatePayload(data) } };
    const patch = lifecyclePatch(lifecycle, revision + 1);
    return { result: { status: 'saved', updates: libraryUpdatePayload({ ...data, ...patch }) }, patch };
  });
  if (result.status === 'saved') broadcastLibraryChange(input, result.updates);
  return result;
}

export async function reviewLibraryUpdate(input: ComponentEditTarget & { version: number; expected?: string; selected?: string[] }) {
  if (!input || ![input.diagramId, input.versionId, input.componentId].every(libraryRecordId) ||
    !libraryVersion(input.version) || (input.expected !== undefined && (typeof input.expected !== 'string' || !/^[a-f0-9]{64}$/.test(input.expected)))) {
    return { status: 'invalid' } as const;
  }
  if (input.selected !== undefined && (!input.expected || !Array.isArray(input.selected) || !input.selected.length ||
    input.selected.length > 1000 || input.selected.some((key) => typeof key !== 'string' || key.length > 220))) return { status: 'invalid' } as const;
  const selected = input.selected ? new Set(input.selected) : null;
  const result = await editActiveComponent<UpdateResult>(input, async (data, user, _requirements, { tx, projectId, nodeType }) => {
    const pin = libraryUsage(data);
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope || !pin || (nodeType !== 'hardware' && nodeType !== 'software')) return { result: { status: 'unavailable' } };
    const from = additionsThrough(pin);
    const to = input.version;
    if (to <= pin.version || to < libraryRevisionFloor(pin)) return { result: { status: 'up-to-date' } };
    const rows = await tx.componentLibraryVersion.findMany({
      where: { entryId: pin.entryId, entry: { ...scope, nodeType }, number: { in: [...libraryRevisionVersions(pin), to] } },
      select: { number: true, snapshot: true },
    });
    const snapshots = new Map(rows.map(({ number, snapshot }) => [number, readLibrarySnapshot(nodeType, snapshot)]));
    const before = snapshots.get(from);
    const after = snapshots.get(to);
    if (!before || !after) return { result: { status: 'unavailable' } };
    const comparison = compareLibraryUpdate(before, after, data);
    const lifecycle = planLibraryLifecycle(data, pin, snapshots, to);
    comparison.metadata.push(...lifecycle.manual);
    const revisions = [...planLibraryRevisions(data, pin, snapshots, to), ...lifecycle.revisions];
    comparison.differences = comparison.differences.filter((difference) => {
      if (difference.kind !== 'changed') return true;
      const offered = revisions.find(({ collection, sourceId }) => collection === difference.collection && sourceId === difference.id);
      const adopted = Object.values(pin.updated?.[difference.collection] ?? {})
        .find(({ sourceId, version }) => sourceId === difference.id && version === to);
      return !difference.fields?.every(({ field }) => offered?.fields.some((candidate) => candidate.field === field) || adopted?.fields[field]);
    });
    const impact = libraryRevisionImpact(data, revisions, to, (pin.updateRevision ?? 0) + 1);
    const token = createHash('sha256').update(JSON.stringify([input.diagramId, input.versionId, input.componentId,
      pin.entryId, from, to, pin.updateRevision, comparison, revisions, impact])).digest('hex');
    if (input.expected === undefined) return { result: { status: 'preview', from, to, token, comparison,
      revisions: revisions.map(({ key, collection, id, sourceId, title, fields }) => ({ key, collection, id, sourceId, title, fields })), impact } };
    if (input.expected !== token) return { result: { status: 'preview-changed' } };
    const chosen = selected ? revisions.filter(({ key }) => selected.has(key)) : [];
    if (selected ? chosen.length !== selected.size : !comparison.differences.some(({ kind }) => kind === 'new')) {
      return { result: { status: 'up-to-date' } };
    }
    const patch = selected ? applyLibraryRevisions(data, pin, chosen, to)
      : preserveLibraryUpdates(data, prepareLibraryAdditions(after, data, comparison, pin, to, randomUUID));
    // Include earlier additions so a client that missed a live event can catch up.
    const additions = libraryUpdatePayload(patch);
    return { result: { status: 'applied', version: to, additions, mode: selected ? 'revisions' : 'additions' }, patch };
  });
  if (result.status === 'applied') broadcastLibraryChange(input, result.additions);
  return result;
}

export async function confirmLibraryReview(input: ComponentEditTarget & Pick<LibraryReviewNotice, 'kind' | 'id' | 'revision'>) {
  if (!input || ![input.diagramId, input.versionId, input.componentId, input.id].every(libraryRecordId) ||
    !['risk', 'measure', 'test'].includes(input.kind) || !libraryVersion(input.revision)) return { status: 'invalid' } as const;
  type Result = { status: 'saved'; updates: Partial<NodeData> } | { status: 'unavailable' | 'preview-changed' };
  const result = await editActiveComponent<Result>(input, async (data, user, _requirements, { tx, projectId }) => {
    const pin = libraryUsage(data);
    if (!pin || !await libraryScope(tx, projectId, user.id)) return { result: { status: 'unavailable' } };
    const notices = pin.reviewNotices ?? [];
    const notice = notices.find(({ kind, id }) => kind === input.kind && id === input.id);
    if (!notice || notice.revision !== input.revision) return { result: { status: 'preview-changed' } };
    if (notice.reviewedAt) return { result: { status: 'saved', updates: libraryUpdatePayload(data) } };
    if (notice.kind === 'test' && notice.previousStatus !== undefined &&
      data.securityTests?.find(({ id }) => id === notice.id)?.status === 'untested') return { result: { status: 'unavailable' } };
    const reviewed = { ...notice, reviewedAt: new Date().toISOString(), reviewedBy: user.name ?? '' };
    const componentLibrary = { ...pin, updateRevision: (pin.updateRevision ?? 0) + 1,
      reviewNotices: notices.map((item) => item === notice ? reviewed : item) };
    return { result: { status: 'saved', updates: libraryUpdatePayload({ ...data, componentLibrary }) }, patch: { componentLibrary } };
  });
  if (result.status === 'saved') broadcastLibraryChange(input, result.updates);
  return result;
}

type PublishTarget = { name: string; requestId: string } | { entryId: string; expectedVersion: number };
type PublishResult = { status: 'saved'; entryId: string; version: number } |
  { status: 'invalid' | 'unavailable' | 'missing' | 'version-changed' | 'conflict' };

export async function publishLibraryComponent(source: ComponentEditTarget, destination: PublishTarget): Promise<PublishResult> {
  if (!source || ![source.diagramId, source.versionId, source.componentId].every(libraryRecordId) || !destination || typeof destination !== 'object') {
    return { status: 'invalid' };
  }
  const entry = 'entryId' in destination ? destination : null;
  const fresh = 'name' in destination ? destination : null;
  const name = libraryName(fresh?.name);
  if (entry ? !libraryRecordId(entry.entryId) || !libraryVersion(entry.expectedVersion)
    : !fresh || !name || typeof fresh.requestId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(fresh.requestId)) {
    return { status: 'invalid' };
  }
  return editActiveComponent<PublishResult>(source, async (data, user, catalogue, { tx, projectId, nodeType }) => {
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope) return { result: { status: 'unavailable' } };
    const captured = captureLibraryComponent(nodeType, data);
    if (!captured) return { result: { status: 'invalid' } };
    const requirements = captureLibraryRequirements(data, source, readSecurityRequirements(catalogue),
      new Set(captured.data.measures?.map(({ id }) => id)), new Set(captured.data.securityTests?.map(({ id }) => id)));
    const sbomReferences = await presentSbomReferences(tx, projectId, source.versionId, librarySbomReferences(data.sbomComponentKeys));
    const serialized = JSON.stringify({ ...captured, ...(requirements.length > 0 && { requirements }),
      ...(sbomReferences.length > 0 && { sbomReferences }) });
    if (serialized.length > librarySnapshotLimit) return { result: { status: 'invalid' } };
    const snapshot = JSON.parse(serialized) as Prisma.InputJsonValue;
    if (fresh && name) {
      const { requestId: id } = fresh;
      const record = { id, ...scope, name, nodeType: captured.nodeType };
      const created = await tx.componentLibraryEntry.createMany({ data: record, skipDuplicates: true });
      if (created.count) {
        await tx.componentLibraryVersion.create({ data: { entryId: id, number: 1, snapshot, createdBy: user.name ?? '' } });
      } else if (!await tx.componentLibraryEntry.findFirst({ where: record, select: { id: true } })) {
        return { result: { status: 'unavailable' } };
      }
      return { result: { status: 'saved', entryId: id, version: 1 } };
    }
    if (!entry) return { result: { status: 'invalid' } };
    const matching = await tx.componentLibraryEntry.findFirst({ where: { id: entry.entryId, ...scope, nodeType: captured.nodeType }, select: { id: true } });
    if (!matching) return { result: { status: 'unavailable' } };
    // Several products can publish to the same entry in parallel.
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM component_library_entries WHERE id = ${matching.id} FOR UPDATE`;
    if (!rows.length) return { result: { status: 'unavailable' } };
    const latest = await tx.componentLibraryVersion.findFirst({ where: { entryId: matching.id }, orderBy: { number: 'desc' }, select: { number: true } });
    if (latest?.number !== entry.expectedVersion || !libraryVersion(latest.number + 1)) return { result: { status: 'conflict' } };
    const version = latest.number + 1;
    await tx.componentLibraryEntry.update({ where: { id: matching.id }, data: { updatedAt: new Date(),
      versions: { create: { number: version, snapshot, createdBy: user.name ?? '' } },
    } });
    return { result: { status: 'saved', entryId: matching.id, version } };
  });
}
