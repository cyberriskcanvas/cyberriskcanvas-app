import { prisma } from './db';
import type { Prisma } from '@/generated/prisma/client';

export async function withProjectReleaseLock<T>(projectId: string, work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    // A freeze and a file removal must agree on which evidence was still attached.
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`;
    if (!rows.length) throw new Error('Project not found');
    return work(tx);
  });
}
