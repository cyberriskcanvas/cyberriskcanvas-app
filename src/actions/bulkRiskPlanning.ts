'use server';

import { findProjectAssignee } from '@/lib/access';
import { emitDiagramEvent } from '@/lib/diagramEvents';
import { editWorkingDiagram } from '@/lib/workingDiagramEdit';
import { applyRiskPlanningUpdates, parseBulkRiskPlanning, planBulkRiskUpdates } from '@/utils/bulkRiskPlanning';

type Result = ReturnType<typeof planBulkRiskUpdates> | { status: 'invalid' | 'invalid-assignee' | 'version-changed' | 'forbidden' };

export async function saveBulkRiskPlanning(input: unknown): Promise<Result> {
  const request = parseBulkRiskPlanning(input);
  if (!request) return { status: 'invalid' };

  const { diagramId, changes, selection } = request;
  const result = await editWorkingDiagram<Result>(request, async ({ nodes, projectId, tx }) => {
    const assignee = changes.ownerUserId ? await findProjectAssignee(projectId, changes.ownerUserId, tx) : null;
    if (changes.ownerUserId && !assignee) return { result: { status: 'invalid-assignee' } };

    const result = planBulkRiskUpdates(nodes, selection, changes, assignee?.name || assignee?.email);
    const updated = result.status === 'saved' && result.updates.length ? applyRiskPlanningUpdates(nodes, result.updates) : undefined;
    return { result, updated };
  });

  if (result.status === 'saved' && result.updates.length) {
    emitDiagramEvent(diagramId, 'risk-plans-saved', { updates: result.updates });
  }
  return result;
}
