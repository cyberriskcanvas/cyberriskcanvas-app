import Redis from 'ioredis';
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
type DiagramBuffer = { patch: DiagramPatch; userId: string };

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

export async function withDiagramWriteLock<T>(id: string, write: (tx: Prisma.TransactionClient) => Promise<T>, tx?: Prisma.TransactionClient): Promise<T> {
  if (!tx) return prisma.$transaction((transaction) => withDiagramWriteLock(id, write, transaction));
  // Serialize full canvas saves, scoped edits, and buffer flushes for this diagram.
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM diagrams WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
  if (!rows.length) throw new Error('Diagram not found');
  return write(tx);
}

export async function bufferDiagram(
  id: string, patch: DiagramPatch, userId: string, tx?: Prisma.TransactionClient, { strict = false } = {},
): Promise<void> {
  if (!tx) return withDiagramWriteLock(id, (locked) => bufferDiagram(id, patch, userId, locked, { strict }));
  const key = `diagram:${id}`;
  try {
    const existing = await redis.get(key);
    const current: DiagramBuffer = existing ? JSON.parse(existing) : { patch: {}, userId };
    const merged: DiagramPatch = { ...current.patch };
    if (patch.nodes !== undefined) merged.nodes = patch.nodes;
    if (patch.edges !== undefined) merged.edges = patch.edges;
    if (patch.viewport !== undefined) merged.viewport = patch.viewport;
    if (patch.name !== undefined) merged.name = patch.name;
    const results = await redis.multi()
      .set(key, JSON.stringify({ patch: merged, userId }), 'EX', TTL_SECONDS)
      .sadd(DIRTY_SET, id)
      .exec();
    if (!results || results.some(([error]) => error)) throw new Error('Diagram buffer write failed.');
  } catch (error) {
    if (strict && process.env.REDIS_URL) throw error;
    // Redis unavailable - write directly to Postgres as fallback
    await tx.diagram.update({ where: { id, deletedAt: null }, data: patch as Record<string, unknown> });
  }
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
    const raw = await withDiagramWriteLock(id, async (tx) => {
      const current = await redis.get(key);
      if (!current) return null;
      const { patch }: DiagramBuffer = JSON.parse(current);
      await tx.diagram.update({ where: { id, deletedAt: null }, data: patch as Record<string, unknown> });
      return current;
    });
    if (!raw) return;
    await redis.eval(
      `if redis.call('GET', KEYS[1]) == ARGV[1] then
         redis.call('DEL', KEYS[1])
         redis.call('SREM', KEYS[2], ARGV[2])
       end
       return 0`,
      2, key, DIRTY_SET, raw, id,
    );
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
