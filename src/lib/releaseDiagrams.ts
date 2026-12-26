import type { Prisma } from '@/generated/prisma/client';
import { prisma } from './db';
import { readBufferedDiagramPatches } from './redis';

async function workingDiagramPatches(projectIds: string[], database: Pick<Prisma.TransactionClient, 'diagram'> = prisma) {
  const where = { projectId: { in: projectIds }, deletedAt: null };
  const diagramIds = await database.diagram.findMany({ where, select: { id: true } });
  const ids = diagramIds.map(({ id }) => id);
  const pending = await readBufferedDiagramPatches(ids);
  return { where: { ...where, id: { in: ids } }, pending };
}

/** Acknowledged editor state, including edits that still await the background flush. */
export async function readReleaseDiagrams(projectId: string, database: Pick<Prisma.TransactionClient, 'diagram'> = prisma) {
  const { where, pending } = await workingDiagramPatches([projectId], database);
  // A buffer removed by a completed flush is already in PostgreSQL by the time we read it here.
  const diagrams = await database.diagram.findMany({
    where,
    select: { id: true, name: true, nodes: true, edges: true, viewport: true },
  });
  return diagrams.map((diagram) => {
    const patch = pending.get(diagram.id);
    return {
      id: diagram.id,
      name: patch?.name ?? diagram.name,
      nodes: patch?.nodes ?? diagram.nodes,
      edges: patch?.edges ?? diagram.edges,
      viewport: patch?.viewport ?? diagram.viewport,
    };
  });
}

export type ReleaseDiagrams = Awaited<ReturnType<typeof readReleaseDiagrams>>;

/** Only the fields the measure worklists need from each working diagram. */
export async function readMeasureDiagrams(projectIds: string[]) {
  if (projectIds.length === 0) return [];
  const { where, pending } = await workingDiagramPatches(projectIds);
  const diagrams = await prisma.diagram.findMany({
    where, select: { id: true, name: true, projectId: true, nodes: true },
  });
  return diagrams.map((diagram) => {
    const patch = pending.get(diagram.id);
    return { ...diagram, name: patch?.name ?? diagram.name, nodes: patch?.nodes ?? diagram.nodes };
  });
}

/** Snapshot graph content is retained when a diagram is soft-deleted. */
export async function readFrozenDiagramSnapshots(projectId: string, versionIds: string[]) {
  const rows = await prisma.diagramVersion.findMany({
    where: { projectVersionId: { in: versionIds }, diagram: { projectId } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { projectVersionId: true, diagramId: true, diagramName: true, diagram: { select: { name: true } }, nodes: true, edges: true, viewport: true },
  });
  const known = new Set<string>();
  return rows.filter(({ diagramId, projectVersionId }) => {
    const key = JSON.stringify([projectVersionId, diagramId]);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  }).map(({ diagramId, diagram, diagramName, ...row }) => ({
    id: diagramId, name: diagramName ?? diagram.name, nameRecorded: diagramName !== null, ...row,
  }));
}
