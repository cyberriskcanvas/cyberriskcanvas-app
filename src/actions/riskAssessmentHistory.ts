'use server';

import { assertDiagramAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readBufferedRiskHistory } from '@/lib/redis';
import type { AssessmentSnapshot } from '@/utils/riskAssessmentHistory';
import { isRecordId } from '@/utils/validation';

const pageSize = 25;

export async function listRiskAssessmentHistory(diagramId: string, target?: { componentId: string; riskId: string }, before?: string) {
  if (!isRecordId(diagramId) || (target && (!isRecordId(target.componentId) || !isRecordId(target.riskId))) ||
      (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > BigInt('9223372036854775807')))) {
    throw new Error('Invalid risk history request');
  }
  const { user } = await requireSession();
  await assertDiagramAccess(diagramId, user.id);
  const [buffered, rows] = await Promise.all([
    before ? Promise.resolve([]) : readBufferedRiskHistory(diagramId),
    prisma.riskAssessmentHistory.findMany({
      where: { diagramId, ...(target && { componentId: target.componentId, riskId: target.riskId }),
        ...(before && { sequence: { lt: BigInt(before) } }) },
      orderBy: { sequence: 'desc' },
      take: pageSize + 1,
      select: { sequence: true, eventId: true, componentName: true, riskName: true, versionNumber: true, actorName: true,
        recordedAt: true, before: true, after: true },
    }),
  ]);
  const persistedIds = new Set(rows.map(({ eventId }) => eventId));
  const pendingEntries = buffered
    .filter((entry) => !persistedIds.has(entry.eventId) &&
      (!target || (entry.componentId === target.componentId && entry.riskId === target.riskId)))
    .reverse()
    .map((entry) => ({
      sequence: `pending:${entry.eventId}`,
      componentName: entry.componentName,
      riskName: entry.riskName,
      versionNumber: entry.versionNumber,
      actorName: entry.actorName,
      recordedAt: new Date(entry.recordedAt),
      before: entry.before,
      after: entry.after,
    }));
  const persistedEntries = rows.slice(0, pageSize).map(({ eventId: _eventId, ...row }) => ({
    ...row, sequence: String(row.sequence), before: row.before as AssessmentSnapshot | null, after: row.after as AssessmentSnapshot | null,
  }));
  return {
    entries: [...pendingEntries, ...persistedEntries],
    next: rows.length > pageSize ? persistedEntries.at(-1)?.sequence : undefined,
  };
}
