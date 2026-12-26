'use server';

import { assertDiagramAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import type { AssessmentSnapshot } from '@/utils/riskAssessmentHistory';

const pageSize = 25;

export async function listRiskAssessmentHistory(diagramId: string, target?: { componentId: string; riskId: string }, before?: string) {
  const validId = (id: unknown) => typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('\0');
  if (!validId(diagramId) || (target && (!validId(target.componentId) || !validId(target.riskId))) ||
      (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > BigInt('9223372036854775807')))) {
    throw new Error('Invalid risk history request');
  }
  const { user } = await requireSession();
  await assertDiagramAccess(diagramId, user.id);
  const rows = await prisma.riskAssessmentHistory.findMany({
    where: { diagramId, ...(target && { componentId: target.componentId, riskId: target.riskId }),
      ...(before && { sequence: { lt: BigInt(before) } }) },
    orderBy: { sequence: 'desc' },
    take: pageSize + 1,
    select: { sequence: true, componentName: true, riskName: true, versionNumber: true, actorName: true,
      recordedAt: true, before: true, after: true },
  });
  const entries = rows.slice(0, pageSize).map((row) => ({
    ...row, sequence: String(row.sequence), before: row.before as AssessmentSnapshot | null, after: row.after as AssessmentSnapshot | null,
  }));
  return { entries, next: rows.length > pageSize ? entries.at(-1)?.sequence : undefined };
}
