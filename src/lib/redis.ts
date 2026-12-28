import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { riskAssessmentChanges, type AssessmentChange } from '@/utils/riskAssessmentHistory';
import { prisma } from './db';
import type { Prisma } from '../generated/prisma/client';

declare global {
  var redisGlobal: Redis | undefined;
}

export const redis = globalThis.redisGlobal ?? new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
});
if (process.env.NODE_ENV !== 'production') globalThis.redisGlobal = redis;

redis.on('error', (err) => {
  console.warn('[redis]', err.message);
});

const DIRTY_SET = 'diagrams:dirty';
const TTL_SECONDS = 3600;

type DiagramPatch = { nodes?: unknown; edges?: unknown; viewport?: unknown; name?: string };
export type BufferedRiskChange = AssessmentChange & {
  eventId: string; versionNumber: number | null; actorId: string; actorName: string; recordedAt: string;
};
type DiagramBuffer = { patch: DiagramPatch; userId: string; riskHistory?: BufferedRiskChange[] };

async function readDiagramBuffer(id: string) {
  if (redis.status === 'wait') await redis.connect();
  const raw = await redis.get(`diagram:${id}`);
  return raw ? { raw, buffer: JSON.parse(raw) as DiagramBuffer } : null;
}

async function persistRiskHistory(tx: Prisma.TransactionClient, diagramId: string, history: BufferedRiskChange[] = []) {
  if (!history.length) return;
  await tx.riskAssessmentHistory.createMany({
    data: history.map(({ before, after, ...entry }) => ({ ...entry, diagramId,
      before: before ?? undefined, after: after ?? undefined })),
    // A flush may commit while a subsequent edit has already copied its buffer.
    skipDuplicates: true,
  });
}

async function recordRiskChanges(
  tx: Prisma.TransactionClient, id: string, userId: string, previous: unknown, incoming: unknown,
): Promise<BufferedRiskChange[]> {
  if (!Array.isArray(incoming)) return [];
  const stored = Array.isArray(previous) ? previous : (await tx.diagram.findUniqueOrThrow({
    where: { id }, select: { nodes: true },
  })).nodes;
  const changes = riskAssessmentChanges(Array.isArray(stored) ? stored : [], incoming);
  if (!changes.length) return [];
  const [version, actor] = await Promise.all([
    tx.projectVersion.findFirst({
      where: { status: 'active', project: { diagrams: { some: { id } } } },
      orderBy: { number: 'desc' }, select: { number: true },
    }),
    tx.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
  ]);
  const recordedAt = new Date().toISOString();
  return changes.map((change) => ({ ...change, eventId: randomUUID(), versionNumber: version?.number ?? null,
    actorId: userId, actorName: actor?.name || actor?.email || userId, recordedAt }));
}

export async function readBufferedRiskHistory(id: string): Promise<BufferedRiskChange[]> {
  try {
    return (await readDiagramBuffer(id))?.buffer.riskHistory ?? [];
  } catch {
    return [];
  }
}

export async function readBufferedDiagramPatches(ids: string[], { strict = true } = {}): Promise<Map<string, DiagramPatch>> {
  const patches = new Map<string, DiagramPatch>();
  if (!ids.length) return patches;
  let entries: (string | null)[];
  try {
    if (redis.status === 'wait') await redis.connect();
    entries = await redis.mget(...ids.map((id) => `diagram:${id}`));
  } catch (error) {
    // Installations without Redis persist edits directly to PostgreSQL.
    if (!strict || !process.env.REDIS_URL) return patches;
    throw new Error('Pending diagram edits could not be read from Redis.', { cause: error });
  }
  entries.forEach((entry, index) => {
    if (entry) patches.set(ids[index], (JSON.parse(entry) as DiagramBuffer).patch);
  });
  return patches;
}

export async function withDiagramWriteLock<T>(
  id: string, write: (tx: Prisma.TransactionClient) => Promise<T>, tx?: Prisma.TransactionClient,
): Promise<T> {
  if (!tx) return prisma.$transaction((locked) => withDiagramWriteLock(id, write, locked));
  // Serialize full canvas saves, scoped edits, and buffer flushes for this diagram.
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM diagrams WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
  if (!rows.length) throw new Error('Diagram not found');
  return write(tx);
}

export async function bufferDiagram(
  id: string, patch: DiagramPatch, userId: string, tx?: Prisma.TransactionClient, { strict = false } = {},
): Promise<void> {
  if (!tx) return withDiagramWriteLock(id, (locked) => bufferDiagram(id, patch, userId, locked, { strict }));
  let current: DiagramBuffer | undefined;
  let redisAvailable = true;
  try {
    current = (await readDiagramBuffer(id))?.buffer;
  } catch (error) {
    if (strict && process.env.REDIS_URL) throw error;
    redisAvailable = false;
  }
  const changes = await recordRiskChanges(tx, id, userId, current?.patch.nodes, patch.nodes);
  const history = [...(current?.riskHistory ?? []), ...changes];
  const merged: DiagramPatch = { ...current?.patch };
  if (patch.nodes !== undefined) merged.nodes = patch.nodes;
  if (patch.edges !== undefined) merged.edges = patch.edges;
  if (patch.viewport !== undefined) merged.viewport = patch.viewport;
  if (patch.name !== undefined) merged.name = patch.name;
  if (redisAvailable) {
    try {
      const results = await redis.multi()
        .set(`diagram:${id}`, JSON.stringify({ patch: merged, userId, ...(history.length && { riskHistory: history }) }), 'EX', TTL_SECONDS)
        .sadd(DIRTY_SET, id)
        .exec();
      if (!results || results.some(([error]) => error)) throw new Error('Diagram buffer write failed.');
      return;
    } catch (error) {
      if (strict && process.env.REDIS_URL) throw error;
    }
  }
  await tx.diagram.update({ where: { id, deletedAt: null }, data: merged as Record<string, unknown> });
  await persistRiskHistory(tx, id, history);
  if (redisAvailable) await discardDiagramBuffer(id);
}

export async function retainBufferedRiskHistory(id: string, tx: Prisma.TransactionClient) {
  let current: Awaited<ReturnType<typeof readDiagramBuffer>>;
  try {
    current = await readDiagramBuffer(id);
  } catch (error) {
    if (process.env.REDIS_URL) throw error;
    return;
  }
  await persistRiskHistory(tx, id, current?.buffer.riskHistory);
}

/** Drops buffered edits of a diagram without writing them, e.g. when the diagram is deleted. */
export async function discardDiagramBuffer(id: string): Promise<void> {
  try {
    await redis.pipeline().del(`diagram:${id}`).srem(DIRTY_SET, id).exec();
  } catch {
    // Redis unavailable - nothing buffered
  }
}

export async function flushDiagram(id: string): Promise<void> {
  const key = `diagram:${id}`;
  try {
    if (await redis.exists(key) === 0) return;
    const flushed = await withDiagramWriteLock(id, async (tx) => {
      const current = await readDiagramBuffer(id);
      if (!current) return null;
      const { patch, riskHistory } = current.buffer;
      await tx.diagram.update({ where: { id, deletedAt: null }, data: patch as Record<string, unknown> });
      await persistRiskHistory(tx, id, riskHistory);
      return { raw: current.raw, flushedIds: new Set((riskHistory ?? []).map(({ eventId }) => eventId)) };
    });
    if (!flushed) return;
    const deleted = await redis.eval(
      `if redis.call('GET', KEYS[1]) == ARGV[1] then
         redis.call('DEL', KEYS[1])
         redis.call('SREM', KEYS[2], ARGV[2])
         return 1
       end
       return 0`,
      2, key, DIRTY_SET, flushed.raw, id,
    );
    // If a concurrent edit landed before DEL, prune already-persisted history entries so Redis cannot grow unbounded.
    if (deleted === 0 && flushed.flushedIds.size > 0) {
      await withDiagramWriteLock(id, async () => {
        const latest = await readDiagramBuffer(id);
        if (!latest?.buffer.riskHistory?.length) return;
        const remaining = latest.buffer.riskHistory.filter(({ eventId }) => !flushed.flushedIds.has(eventId));
        if (remaining.length === latest.buffer.riskHistory.length) return;
        const next: DiagramBuffer = { patch: latest.buffer.patch, userId: latest.buffer.userId, ...(remaining.length && { riskHistory: remaining }) };
        await redis.set(key, JSON.stringify(next), 'EX', TTL_SECONDS);
      });
    }
  } catch (err) {
    console.error(`[redis] flush failed for diagram ${id}:`, err);
  }
}

export async function flushAllDirty(): Promise<void> {
  try {
    const ids = await redis.smembers(DIRTY_SET);
    if (ids.length > 0) await Promise.all(ids.map(flushDiagram));
  } catch {
    // Redis unavailable - nothing to flush
  }
}
