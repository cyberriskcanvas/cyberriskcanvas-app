'use server';

import type { Server } from 'socket.io';
import { assignableProjectMember } from '@/lib/access';
import { editWorkingDiagram } from '@/lib/workingDiagramEdit';
import { applyRiskPlanningUpdates, parseBulkRiskPlanning, planBulkRiskUpdates } from '@/utils/bulkRiskPlanning';

type Result = ReturnType<typeof planBulkRiskUpdates> | { status: 'invalid' | 'invalid-assignee' | 'version-changed' | 'forbidden' };

export async function saveBulkRiskPlanning(input: unknown): Promise<Result> {
  const request = parseBulkRiskPlanning(input);
  if (!request) return { status: 'invalid' };

  const { diagramId, changes, selection } = request;
  const result = await editWorkingDiagram<Result>(request, async ({ nodes, projectId, tx }) => {
    const assignee = changes.ownerUserId ? await tx.user.findFirst({
      where: { ...assignableProjectMember(projectId), id: changes.ownerUserId },
      select: { name: true, email: true },
    }) : null;
    if (changes.ownerUserId && !assignee) return { result: { status: 'invalid-assignee' } };

    const result = planBulkRiskUpdates(nodes, selection, changes, assignee?.name || assignee?.email);
    const updated = result.status === 'saved' && result.updates.length ? applyRiskPlanningUpdates(nodes, result.updates) : undefined;
    return { result, updated };
  });

  if (result.status === 'saved' && result.updates.length) {
    (globalThis as { io?: Server }).io?.to(diagramId).emit('risk-plans-saved', { updates: result.updates });
  }
  return result;
}
