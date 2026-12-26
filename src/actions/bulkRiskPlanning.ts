'use server';

import type { Server } from 'socket.io';
import { assignableProjectMember, canWriteProject } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { bufferDiagram, readBufferedDiagramPatches, withDiagramWriteLock } from '@/lib/redis';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { DiagramNode } from '@/types';
import { applyRiskPlanningUpdates, parseBulkRiskPlanning, planBulkRiskUpdates } from '@/utils/bulkRiskPlanning';

type Result = ReturnType<typeof planBulkRiskUpdates> | { status: 'invalid' | 'invalid-assignee' | 'version-changed' | 'forbidden' };

export async function saveBulkRiskPlanning(input: unknown): Promise<Result> {
  const request = parseBulkRiskPlanning(input);
  if (!request) return { status: 'invalid' };

  const { diagramId, versionId, changes, selection } = request;
  const { user } = await requireSession();
  const diagram = await prisma.diagram.findUnique({
    where: { id: diagramId, deletedAt: null },
    select: { projectId: true },
  });
  if (!diagram || !await canWriteProject(diagram.projectId, user.id)) return { status: 'forbidden' };
  const { projectId } = diagram;

  const result = await withProjectReleaseLock(projectId, (tx) => withDiagramWriteLock<Result>(diagramId, async () => {
    if (!await canWriteProject(projectId, user.id, tx)) return { status: 'forbidden' };
    const active = await tx.projectVersion.findFirst({
      where: { id: versionId, projectId, status: 'active' }, select: { id: true },
    });
    if (!active) return { status: 'version-changed' };

    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    const stored = pending?.nodes ?? (await tx.diagram.findUniqueOrThrow({
      where: { id: diagramId, projectId, deletedAt: null }, select: { nodes: true },
    })).nodes;
    const nodes = Array.isArray(stored) ? stored as unknown as DiagramNode[] : [];
    const assignee = changes.ownerUserId ? await tx.user.findFirst({
      where: { ...assignableProjectMember(projectId), id: changes.ownerUserId },
      select: { name: true, email: true },
    }) : null;
    if (changes.ownerUserId && !assignee) return { status: 'invalid-assignee' };

    const result = planBulkRiskUpdates(nodes, selection, changes, assignee?.name || assignee?.email);
    if (result.status === 'saved' && result.updates.length) {
      const updated = applyRiskPlanningUpdates(nodes, result.updates);
      await bufferDiagram(diagramId, { nodes: updated }, user.id, tx, { strict: true });
    }
    return result;
  }, tx));

  if (result.status === 'saved' && result.updates.length) {
    (globalThis as { io?: Server }).io?.to(diagramId).emit('risk-plans-saved', { updates: result.updates });
  }
  return result;
}
