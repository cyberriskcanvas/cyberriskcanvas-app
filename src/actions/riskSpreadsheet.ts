'use server';

import { createHash, randomUUID } from 'node:crypto';
import { assignableProjectMember, listProjectAssignees } from '@/lib/access';
import { emitDiagramEvent } from '@/lib/diagramEvents';
import { editWorkingDiagram, parseWorkingDiagramTarget } from '@/lib/workingDiagramEdit';
import {
  applyImportedRisks, parseRiskImportRows, planRiskImport, type ImportedRiskChange, type RiskImportPreviewRow,
} from '@/utils/riskSpreadsheet';
import { riskPlanningSnapshot } from '@/utils/bulkRiskPlanning';
import { evaluateThreatReview } from '@/utils/threatSuggestionReview';
import { isSha256Hex } from '@/utils/validation';

type Result = { status: 'preview'; rows: RiskImportPreviewRow[]; token: string | null }
  | { status: 'saved'; changes: ImportedRiskChange[] }
  | { status: 'invalid' | 'stale' | 'forbidden' | 'version-changed' };

export async function importRiskSpreadsheet(input: unknown): Promise<Result> {
  const target = parseWorkingDiagramTarget(input);
  if (!target) return { status: 'invalid' };
  const { rows, token } = input as Record<string, unknown>;
  const entries = parseRiskImportRows(rows);
  if (!entries || (token !== undefined && !isSha256Hex(token))) {
    return { status: 'invalid' };
  }

  const result = await editWorkingDiagram<Result>(target, async ({ nodes, projectId, tx, user }) => {
    const hasEmails = entries.some(({ cells }) => Boolean(cells['Owner email'] && cells['Owner email'] !== '-'));
    const ids = [...new Set(entries.flatMap(({ cells }) => cells['Owner ID'] && cells['Owner ID'] !== '-' ? [cells['Owner ID']] : []))];
    const assignees = hasEmails
      ? await listProjectAssignees(projectId, {}, tx)
      : ids.length
        ? await tx.user.findMany({
            where: { ...assignableProjectMember(projectId), id: { in: ids } }, select: { id: true, name: true, email: true },
          })
        : [];
    const plan = planRiskImport(nodes, entries, assignees);
    const valid = plan.rows.every((row) => !('issues' in row));
    const pending = plan.changes.filter(({ row }) => row.action !== 'unchanged');
    // Bind confirmation to the resolved targets and before/after state seen in the preview.
    const expected = valid && pending.length ? createHash('sha256')
      .update(JSON.stringify([target, entries, plan.changes.map(({ risk, ...change }) => ({
        ...change, risk: riskPlanningSnapshot(risk),
      }))])).digest('hex') : null;
    if (token === undefined) return { result: { status: 'preview', rows: plan.rows, token: expected } };
    if (token !== expected) return { result: { status: 'stale' } };

    const components = new Map(nodes.map((node) => [node.id, node]));
    const reviewer = { reviewedBy: user.name || user.email || user.id, reviewedAt: new Date().toISOString() };
    const changes: ImportedRiskChange[] = [];
    for (const { componentId, threatId, threatRevision, risk, row } of pending) {
      if (row.action === 'update') {
        changes.push({ componentId, risk });
        continue;
      }
      const node = components.get(componentId);
      if (!node) return { result: { status: 'stale' } };
      const review = evaluateThreatReview(node.data, threatId, {
        action: 'assess', expectedRevision: threatRevision, likelihood: risk.likelihood, impact: risk.impact,
      }, reviewer, randomUUID);
      if (review.status !== 'saved' || !review.change.risk) return { result: { status: 'stale' } };
      changes.push({ componentId, review: { ...review.change, risk: { ...risk, id: review.change.risk.id } } });
    }
    return { result: { status: 'saved', changes }, updated: applyImportedRisks(nodes, changes) };
  });

  if (result.status === 'saved') {
    emitDiagramEvent(target.diagramId, 'risks-imported', { changes: result.changes });
  }
  return result;
}
