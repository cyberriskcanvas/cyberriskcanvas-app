'use server';

import { assertProjectWriteAccess, assignableProjectMember } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { fetchJiraIssue, jiraConfig, jiraLinkSelect, presentJiraLink } from '@/lib/measureJira';
import { readBufferedDiagramPatches } from '@/lib/redis';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { Prisma } from '@/generated/prisma/client';
import { jiraIssueKey, readMeasureJiraTarget, type MeasureJiraTarget } from '@/utils/measureJira';
import { collectMeasureEntries } from '@/utils/measureWorklist';

type JiraChange = { issueKey: string | null; expected: string | null };

async function availableMeasure(db: Prisma.TransactionClient, target: MeasureJiraTarget, lock: boolean) {
  const { projectId, versionId, diagramId, componentId, measureId } = target;
  const version = await db.projectVersion.findUnique({ where: { id: versionId, projectId, status: 'active' }, select: { id: true } });
  if (!version) return false;
  if (lock) {
    // Keep acknowledged canvas edits and diagram deletion in the same order as the Jira update.
    const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM diagrams WHERE id = ${diagramId} AND "projectId" = ${projectId} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!rows.length) return false;
  }
  const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
  const diagram = await db.diagram.findUnique({ where: { id: diagramId, projectId, deletedAt: null }, select: { id: true, name: true, nodes: true } });
  return !!diagram && collectMeasureEntries([{ ...diagram, nodes: pending?.nodes ?? diagram.nodes }]).some(({ measure, location }) =>
    location.componentId === componentId && measure.id === measureId);
}

export async function saveMeasureJira(target: MeasureJiraTarget, change: JiraChange) {
  const scope = readMeasureJiraTarget(target);
  if (!scope || !change || (change.expected !== null && (typeof change.expected !== 'string' || !change.expected || change.expected.length > 200))) {
    return { status: 'invalid' } as const;
  }
  const { user } = await requireSession();
  await assertProjectWriteAccess(scope.projectId, user.id);
  const key = { versionId: scope.versionId, diagramId: scope.diagramId, componentId: scope.componentId, measureId: scope.measureId };
  const where = { versionId_diagramId_componentId_measureId: key, projectId: scope.projectId };
  const record = await prisma.measureJiraLink.findUnique({ where, select: jiraLinkSelect });
  if ((record?.revision ?? null) !== change.expected) return { status: 'conflict', link: presentJiraLink(record) } as const;

  let issue: { jiraOrigin: string; issueKey: string; issueStatus: string } | null = null;
  if (change.issueKey !== null) {
    const config = jiraConfig(scope.projectId);
    if (!config) return { status: 'not-configured' } as const;
    const requested = jiraIssueKey(change.issueKey, config.project);
    if (!requested) return { status: 'invalid-key' } as const;
    if (!await availableMeasure(prisma, scope, false)) return { status: 'unavailable' } as const;
    const result = await fetchJiraIssue(config, requested);
    if (result.status !== 'found') return result;
    issue = { jiraOrigin: config.origin, ...result.issue };
  }

  return withProjectReleaseLock(scope.projectId, async (tx) => {
    const actor = await tx.user.findFirst({ where: { ...assignableProjectMember(scope.projectId), id: user.id }, select: { id: true } });
    if (!actor || !await availableMeasure(tx, scope, true)) return { status: 'unavailable' } as const;
    const current = await tx.measureJiraLink.findUnique({ where, select: jiraLinkSelect });
    if ((current?.revision ?? null) !== change.expected) return { status: 'conflict', link: presentJiraLink(current) } as const;
    if (!issue) {
      if (current) await tx.measureJiraLink.delete({ where });
      return { status: 'saved', link: null } as const;
    }
    const data = { ...issue, revision: crypto.randomUUID(), syncedAt: new Date() };
    const link = current ? await tx.measureJiraLink.update({ where, data, select: jiraLinkSelect })
      : await tx.measureJiraLink.create({ data: { ...scope, ...data }, select: jiraLinkSelect });
    return { status: 'saved', link: presentJiraLink(link) } as const;
  });
}
