import { canWriteProject } from './access';
import { requireSession } from './auth';
import { prisma } from './db';
import { bufferDiagram, readBufferedDiagramPatches, withDiagramWriteLock } from './redis';
import { withProjectReleaseLock } from './releaseLock';
import type { DiagramNode } from '@/types';
import type { Prisma } from '@/generated/prisma/client';

export type WorkingDiagramTarget = { diagramId: string; versionId: string };
type User = Awaited<ReturnType<typeof requireSession>>['user'];
type WorkingDiagram = {
  nodes: DiagramNode[];
  user: User;
  projectId: string;
  tx: Prisma.TransactionClient;
};

export function parseWorkingDiagramTarget(input: unknown): WorkingDiagramTarget | null {
  if (!input || typeof input !== 'object') return null;
  const { diagramId, versionId } = input as Record<string, unknown>;
  return isDiagramEditId(diagramId) && isDiagramEditId(versionId) ? { diagramId, versionId } : null;
}

function isDiagramEditId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 200 && !value.includes('\0');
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
      where: { id: versionId, projectId, status: 'active' }, select: { id: true },
    });
    if (!active) return { status: 'version-changed' } as const;

    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    const stored = pending?.nodes ?? (await tx.diagram.findUniqueOrThrow({
      where: { id: diagramId, projectId, deletedAt: null }, select: { nodes: true },
    })).nodes;
    const nodes = Array.isArray(stored) ? stored as unknown as DiagramNode[] : [];
    const { result, updated } = await edit({ nodes, user, projectId, tx });
    if (updated) await bufferDiagram(diagramId, { nodes: updated }, user.id, tx, { strict: true });
    return result;
  }, tx));
}
