'use server';

import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import type { Prisma } from '@/generated/prisma/client';
import { captureLibraryComponent, libraryName, libraryRecordId, libraryVersion, type ComponentLibraryEntrySummary, type ComponentLibrarySelection } from '@/utils/componentLibrary';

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
  if (!record?.snapshot || typeof record.snapshot !== 'object' || Array.isArray(record.snapshot)) return null;
  const snapshot = captureLibraryComponent(record.entry.nodeType, record.snapshot.data);
  return snapshot ? { entryId, version: number, name: record.entry.name, snapshot } : null;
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
