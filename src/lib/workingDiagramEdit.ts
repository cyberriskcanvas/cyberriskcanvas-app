import { canWriteProject } from './access';
import { requireSession } from './auth';
import { prisma } from './db';
import { bufferDiagram, readBufferedDiagramPatches, withDiagramWriteLock } from './redis';
import { withProjectReleaseLock } from './releaseLock';
import type { DiagramNode } from '@/types';
import type { Prisma } from '@/generated/prisma/client';
import { isRecordId } from '@/utils/validation';

type WorkingDiagramTarget = { diagramId: string; versionId: string };
type User = Awaited<ReturnType<typeof requireSession>>['user'];
type WorkingDiagram = {
  nodes: DiagramNode[];
  securityRequirements: unknown;
  user: User;
  projectId: string;
  tx: Prisma.TransactionClient;
};

export function parseWorkingDiagramTarget(input: unknown): WorkingDiagramTarget | null {
  if (!input || typeof input !== 'object') return null;
  const { diagramId, versionId } = input as Record<string, unknown>;
  return isRecordId(diagramId, { nonBlank: true }) && isRecordId(versionId, { nonBlank: true }) ? { diagramId, versionId } : null;
}

/** Locks the live diagram row inside a release transaction and overlays buffered Redis edits. */
export async function readLockedWorkingDiagram(
  tx: Prisma.TransactionClient,
  { projectId, diagramId }: { projectId: string; diagramId: string },
) {
  const [stored] = await tx.$queryRaw<{ id: string; name: string; nodes: unknown; edges: unknown }[]>`
    SELECT id, name, nodes, edges FROM diagrams
    WHERE id = ${diagramId} AND "projectId" = ${projectId} AND "deletedAt" IS NULL FOR UPDATE
  `;
  if (!stored) return null;
  const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
  return {
    id: stored.id,
    name: pending?.name ?? stored.name,
    nodes: pending?.nodes ?? stored.nodes,
    edges: pending?.edges ?? stored.edges,
  };
}

export async function editWorkingDiagram<T>(
  { diagramId, versionId }: WorkingDiagramTarget,
  edit: (diagram: WorkingDiagram) => Promise<{ result: T; updated?: DiagramNode[] }>,
): Promise<T | { status: 'forbidden' | 'version-changed' }> {
  const { user } = await requireSession();
  const diagram = await prisma.diagram.findUnique({
    where: { id: diagramId, deletedAt: null },
    select: { projectId: true },
  });
  if (!diagram || !await canWriteProject(diagram.projectId, user.id)) return { status: 'forbidden' };
  const { projectId } = diagram;

  return withProjectReleaseLock(projectId, (tx) => withDiagramWriteLock(diagramId, async () => {
    if (!await canWriteProject(projectId, user.id, tx)) return { status: 'forbidden' } as const;
    const active = await tx.projectVersion.findFirst({
      where: { id: versionId, projectId, status: 'active' }, select: { id: true, securityRequirements: true },
    });
    if (!active) return { status: 'version-changed' } as const;

    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    const stored = pending?.nodes ?? (await tx.diagram.findUniqueOrThrow({
      where: { id: diagramId, projectId, deletedAt: null }, select: { nodes: true },
    })).nodes;
    const nodes = Array.isArray(stored) ? stored as unknown as DiagramNode[] : [];
    const { result, updated } = await edit({
      nodes, securityRequirements: active.securityRequirements, user, projectId, tx,
    });
    if (updated) await bufferDiagram(diagramId, { nodes: updated }, user.id, tx, { strict: true });
    return result;
  }, tx));
}
