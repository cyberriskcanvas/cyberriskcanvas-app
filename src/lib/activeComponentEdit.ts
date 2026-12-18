import { assertDiagramWriteAccess } from './access';
import { requireSession } from './auth';
import { bufferDiagram, readBufferedDiagramPatches, withDiagramWriteLock } from './redis';
import type { DiagramNode, NodeData } from '@/types';

type User = Awaited<ReturnType<typeof requireSession>>['user'];
export type ComponentEditTarget = { diagramId: string; versionId: string; componentId: string };

export async function editActiveComponent<T>(
  target: ComponentEditTarget,
  edit: (data: NodeData, user: User, securityRequirements: unknown) => { result: T; patch?: Partial<NodeData> },
): Promise<T | { status: 'missing' | 'version-changed' }> {
  const session = await requireSession();
  await assertDiagramWriteAccess(target.diagramId, session.user.id);
  return withDiagramWriteLock(target.diagramId, async (tx) => {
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
    const component = nodes.find((node) => node.id === target.componentId);
    if (!component) return { status: 'missing' };

    const { result, patch } = edit(component.data, session.user, active.securityRequirements);
    if (patch) {
      const updated = nodes.map((node) => node === component ? { ...node, data: { ...node.data, ...patch } } : node);
      await bufferDiagram(target.diagramId, { nodes: updated }, session.user.id, tx, { strict: true });
    }
    return result;
  });
}
