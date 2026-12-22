'use server';

import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readBufferedDiagramPatches } from '@/lib/redis';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode, NodeData } from '@/types';
import { captureLibraryComponent, libraryName, libraryRecordId, libraryVersion, type ComponentLibraryEntrySummary, type ComponentLibrarySelection } from '@/utils/componentLibrary';
import { additionsThrough, compareLibraryUpdate, libraryUsage, prepareLibraryAdditions, preserveLibraryAdditions } from '@/utils/componentLibraryUpdates';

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
  if (![projectId, entryId].every(libraryRecordId) || !libraryVersion(number)) return null;
  const { user } = await requireSession();
  const scope = await libraryScope(prisma, projectId, user.id);
  if (!scope) return null;
  const record = await prisma.componentLibraryVersion.findFirst({ where: { entryId, number, entry: scope },
    select: { snapshot: true, entry: { select: { name: true, nodeType: true } } },
  });
  if (!record) return null;
  const snapshot = readLibrarySnapshot(record.entry.nodeType, record.snapshot);
  return snapshot ? { entryId, version: number, name: record.entry.name, snapshot } : null;
}

function readLibrarySnapshot(nodeType: string, snapshot: Prisma.JsonValue) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  return captureLibraryComponent(nodeType, snapshot.data);
}

type Usage = { project: string; diagramId: string; diagram: string; componentId: string;
  component: string; version: number; additionsThrough: number };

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
          componentId: id, component: data.label, version: pin.version, additionsThrough: additionsThrough(pin) });
      }
    }
    after = diagrams.length === 100 ? diagrams.at(-1)?.id : undefined;
  } while (after);
  return usages.sort((a, b) => a.project.localeCompare(b.project) || a.diagram.localeCompare(b.diagram) || a.component.localeCompare(b.component));
}

type UpdateResult = {
  status: 'preview'; from: number; to: number; token: string; comparison: ReturnType<typeof compareLibraryUpdate>;
} | { status: 'applied'; version: number; additions: Partial<NodeData> }
  | { status: 'invalid' | 'unavailable' | 'up-to-date' | 'preview-changed' };

export async function reviewLibraryUpdate(input: ComponentEditTarget & { version: number; expected?: string }) {
  if (!input || ![input.diagramId, input.versionId, input.componentId].every(libraryRecordId) ||
    !libraryVersion(input.version) || (input.expected !== undefined && (typeof input.expected !== 'string' || !/^[a-f0-9]{64}$/.test(input.expected)))) {
    return { status: 'invalid' } as const;
  }
  const result = await editActiveComponent<UpdateResult>(input, async (data, user, _requirements, { tx, projectId, nodeType }) => {
    const pin = libraryUsage(data);
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope || !pin || (nodeType !== 'hardware' && nodeType !== 'software')) return { result: { status: 'unavailable' } };
    const from = additionsThrough(pin);
    const to = input.version;
    if (to <= from) return { result: { status: 'up-to-date' } };
    const rows = await tx.componentLibraryVersion.findMany({
      where: { entryId: pin.entryId, entry: { ...scope, nodeType }, number: { in: [from, to] } },
      select: { number: true, snapshot: true },
    });
    const snapshots = new Map(rows.map(({ number, snapshot }) => [number, readLibrarySnapshot(nodeType, snapshot)]));
    const before = snapshots.get(from);
    const after = snapshots.get(to);
    if (!before || !after) return { result: { status: 'unavailable' } };
    const comparison = compareLibraryUpdate(before, after, data);
    const token = createHash('sha256').update(JSON.stringify([input.diagramId, input.versionId, input.componentId, pin.entryId, from, to, comparison])).digest('hex');
    if (input.expected === undefined) return { result: { status: 'preview', from, to, token, comparison } };
    if (input.expected !== token) return { result: { status: 'preview-changed' } };
    if (!comparison.differences.some(({ kind }) => kind === 'new')) return { result: { status: 'up-to-date' } };
    const added = prepareLibraryAdditions(after, data, comparison, pin, to, randomUUID);
    const patch = preserveLibraryAdditions(data, added);
    // Include earlier additions so a client that missed a live event can catch up.
    const addedIn = patch.componentLibrary?.addedIn;
    const additions = { componentLibrary: patch.componentLibrary,
      assets: patch.assets?.filter(({ id }) => addedIn?.assets?.[id]),
      threats: patch.threats?.filter(({ id }) => addedIn?.threats?.[id]),
      measures: patch.measures?.filter(({ id }) => addedIn?.measures?.[id]),
      securityTests: patch.securityTests?.filter(({ id }) => addedIn?.securityTests?.[id]),
    };
    return { result: { status: 'applied', version: to, additions }, patch };
  });
  if (result.status === 'applied') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('component-library-updated', {
      componentId: input.componentId, additions: result.additions,
    });
  }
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
  return editActiveComponent<PublishResult>(source, async (data, user, _requirements, { tx, projectId, nodeType }) => {
    const scope = await libraryScope(tx, projectId, user.id);
    if (!scope) return { result: { status: 'unavailable' } };
    const captured = captureLibraryComponent(nodeType, data);
    if (!captured) return { result: { status: 'invalid' } };
    const snapshot = JSON.parse(JSON.stringify(captured)) as Prisma.InputJsonValue;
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
