import type { Prisma } from '@/generated/prisma/client';
import { prisma } from './db';

export async function hasActiveEvidenceFiles(
  db: Pick<Prisma.TransactionClient, 'measureEvidence'>, projectId: string, ids: readonly string[],
): Promise<boolean> {
  if (!ids.length) return true;
  return await db.measureEvidence.count({
    where: { id: { in: [...ids] }, projectId, diagram: { projectId }, removedAt: null },
  }) === ids.length;
}

export async function readRequirementEvidenceRecords(
  projectId: string, ids?: string[], activeOnly = false,
  database: Pick<Prisma.TransactionClient, 'measureEvidence'> = prisma,
) {
  if (ids?.length === 0) return [];
  const records = await database.measureEvidence.findMany({
    where: {
      projectId, diagram: { projectId },
      ...(ids && { id: { in: ids } }), ...(activeOnly && { removedAt: null }),
    },
    select: { id: true, name: true, diagramId: true, removedAt: true, diagram: { select: { name: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  return records.map(({ id, name, diagramId, removedAt, diagram }) => ({
    id, name, diagramId, diagramName: diagram.name, removed: removedAt !== null,
  }));
}
