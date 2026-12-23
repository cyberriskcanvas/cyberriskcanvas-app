import { assertDiagramWriteAccess } from './access';
import { requireSession } from './auth';
import { prisma } from './db';
import { withProjectReleaseLock } from './releaseLock';
import { bufferDiagram, readBufferedDiagramPatches, withDiagramWriteLock } from './redis';
import type { DiagramNode, NodeData } from '@/types';
import type { Prisma } from '@/generated/prisma/client';

type User = Awaited<ReturnType<typeof requireSession>>['user'];
export type ComponentEditTarget = { diagramId: string; versionId: string; componentId: string };
type ComponentEdit<T> = { result: T; patch?: Partial<NodeData> };

export async function editActiveComponent<T>(
  target: ComponentEditTarget,
  edit: (
    data: NodeData, user: User, securityRequirements: unknown,
    context: { tx: Prisma.TransactionClient; nodeType: DiagramNode['type']; projectId: string },
  ) => ComponentEdit<T> | Promise<ComponentEdit<T>>,
  { lockProject = false } = {},
): Promise<T | { status: 'missing' | 'version-changed' }> {
  const session = await requireSession();
  await assertDiagramWriteAccess(target.diagramId, session.user.id);
  const write = async (tx: Prisma.TransactionClient): Promise<T | { status: 'missing' | 'version-changed' }> => {
    const pending = (await readBufferedDiagramPatches([target.diagramId])).get(target.diagramId);
    const diagram = await tx.diagram.findUniqueOrThrow({
      where: { id: target.diagramId },
      select: { projectId: true, nodes: true },
    });
    const active = await tx.projectVersion.findFirst({
      where: { id: target.versionId, projectId: diagram.projectId, status: 'active' },
      select: { securityRequirements: true },
    });
    if (!active) return { status: 'version-changed' };

    const stored = pending?.nodes ?? diagram.nodes;
    if (!Array.isArray(stored)) return { status: 'missing' };
    const nodes = stored as unknown as DiagramNode[];
    const component = nodes.find((node) => node?.id === target.componentId);
    if (!component) return { status: 'missing' };

    const { result, patch } = await edit(component.data, session.user, active.securityRequirements, {
      tx, nodeType: component.type, projectId: diagram.projectId,
    });
    if (patch) {
      const updated = nodes.map((node) => node === component ? { ...node, data: { ...node.data, ...patch } } : node);
      await bufferDiagram(target.diagramId, { nodes: updated }, session.user.id, tx, { strict: true });
    }
    return result;
  };
  if (!lockProject) return withDiagramWriteLock(target.diagramId, write);
  const diagram = await prisma.diagram.findUnique({ where: { id: target.diagramId, deletedAt: null }, select: { projectId: true } });
  if (!diagram) return { status: 'missing' };
  // SBOM ingestion and release use the same project lock. Lock the diagram second.
  return withProjectReleaseLock(diagram.projectId, (tx) => withDiagramWriteLock(target.diagramId, write, tx));
}
