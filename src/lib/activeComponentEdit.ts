import type { requireSession } from './auth';
import { editWorkingDiagram } from './workingDiagramEdit';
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
): Promise<T | { status: 'missing' | 'version-changed' }> {
  const outcome = await editWorkingDiagram<T | { status: 'missing' }>(target, async ({
    nodes, securityRequirements, user, projectId, tx,
  }) => {
    const component = nodes.find((node) => node?.id === target.componentId);
    if (!component) return { result: { status: 'missing' } };
    const { result, patch } = await edit(component.data, user, securityRequirements, {
      tx, nodeType: component.type, projectId,
    });
    return {
      result,
      ...(patch && {
        updated: nodes.map((node) => node === component ? { ...node, data: { ...node.data, ...patch } } : node),
      }),
    };
  });
  if (outcome && typeof outcome === 'object' && 'status' in outcome && outcome.status === 'forbidden') {
    throw new Error('Diagram not found');
  }
  return outcome as T | { status: 'missing' | 'version-changed' };
}
