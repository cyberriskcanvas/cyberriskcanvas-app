import { prisma } from './db';
import { readBufferedDiagramPatches } from './redis';

/** Acknowledged editor state, including edits that still await the background flush. */
export async function readReleaseDiagrams(projectId: string) {
  const where = { projectId, deletedAt: null };
  const diagramIds = await prisma.diagram.findMany({ where, select: { id: true } });
  const ids = diagramIds.map(({ id }) => id);
  const pending = await readBufferedDiagramPatches(ids);
  // A buffer removed by a completed flush is already in PostgreSQL by the time we read it here.
  const diagrams = await prisma.diagram.findMany({
    where: { ...where, id: { in: ids } },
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
