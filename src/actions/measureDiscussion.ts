'use server';

import { assertProjectAccess, assertProjectWriteAccess, assignableProjectMember, canWriteProject, findProjectAssignee, listProjectAssignees } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { isVersionActive, readWorkingDiagram } from '@/lib/releaseDiagrams';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import { readLockedWorkingDiagram } from '@/lib/workingDiagramEdit';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode } from '@/types';
import { isDiscussionId, isMeasureCommentId, parseMeasureComment, type DiscussionCursor, type MeasureDiscussionTarget } from '@/utils/measureDiscussion';
import { measureWorklistHref } from '@/utils/measurePlanning';
import { parseTimestampCursor } from '@/utils/validation';
import { visibleProjectIds } from './projects';

const commentSelect = {
  id: true, authorName: true, body: true, createdAt: true,
  mentions: { select: { userId: true, displayName: true }, orderBy: [{ displayName: 'asc' }, { userId: 'asc' }] },
} satisfies Prisma.MeasureCommentSelect;
const commentOrder = [{ createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.MeasureCommentOrderByWithRelationInput[];
const discussionPageSize = 20;
const mentionPageSize = 20;

function discussionWhere(target: MeasureDiscussionTarget) {
  if (!target || ![target.projectId, target.versionId, target.diagramId, target.componentId, target.measureId].every(isDiscussionId)) {
    throw new Error('Invalid measure discussion');
  }
  const { projectId, versionId, diagramId, componentId, measureId } = target;
  return { projectId, versionId, diagramId, componentId, measureId };
}

function hasMeasure(nodes: unknown, { componentId, measureId }: MeasureDiscussionTarget) {
  if (!Array.isArray(nodes)) return false;
  const component = (nodes as DiagramNode[]).find((node) => node?.id === componentId);
  return Array.isArray(component?.data?.measures) && component.data.measures.some((measure) => measure?.id === measureId);
}

function olderComments(before: DiscussionCursor | null): Prisma.MeasureCommentWhereInput {
  if (before === null) return {};
  const parsed = parseTimestampCursor(before);
  if (!parsed || !isMeasureCommentId(parsed.id)) throw new Error('Invalid discussion cursor');
  return { OR: [{ createdAt: { lt: parsed.date } }, { createdAt: parsed.date, id: { lt: parsed.id } }] };
}

function presentComment({ createdAt, ...record }: Prisma.MeasureCommentGetPayload<{ select: typeof commentSelect }>) {
  return { ...record, createdAt: createdAt.toISOString() };
}

export async function getMeasureDiscussion(target: MeasureDiscussionTarget, before: DiscussionCursor | null = null, focusId?: string) {
  const { user } = await requireSession();
  const where = discussionWhere(target);
  const { projectId, versionId, diagramId } = where;
  await assertProjectAccess(projectId, user.id);
  const version = await prisma.projectVersion.findUnique({ where: { id: versionId, projectId }, select: { status: true } });
  if (version?.status === 'frozen') {
    const snapshot = await prisma.diagramVersion.findFirst({
      where: { projectVersionId: versionId, diagramId, diagram: { projectId } },
      select: { nodes: true }, orderBy: commentOrder,
    });
    if (!hasMeasure(snapshot?.nodes, target)) return null;
  } else if (version?.status === 'active') {
    const diagram = await readWorkingDiagram(diagramId, projectId);
    if (!diagram || !hasMeasure(diagram.nodes, target)) return null;
    if (!await isVersionActive(projectId, versionId)) return null;
  } else return null;

  const canPost = version.status === 'active' && await canWriteProject(projectId, user.id);
  const [records, focused, members] = await Promise.all([
    prisma.measureComment.findMany({
      where: { ...where, ...olderComments(before) }, select: commentSelect, orderBy: commentOrder, take: discussionPageSize + 1,
    }),
    isMeasureCommentId(focusId) && !before ? prisma.measureComment.findUnique({ where: { id: focusId, ...where }, select: commentSelect }) : null,
    canPost && !before ? listProjectAssignees(projectId, { excludeUserId: user.id }) : [],
  ]);
  const entries = records.slice(0, discussionPageSize).map(presentComment);
  const last = entries.at(-1);
  const displayedIds = entries.map(({ id }) => id);
  if (focused && !displayedIds.includes(focused.id)) displayedIds.push(focused.id);
  if (displayedIds.length) {
    await prisma.measureCommentMention.updateMany({
      where: { userId: user.id, readAt: null, commentId: { in: displayedIds } }, data: { readAt: new Date() },
    });
  }
  return {
    entries, focused: focused && presentComment(focused), canPost, members,
    next: last && records.length > discussionPageSize ? { id: last.id, createdAt: last.createdAt } : null,
  };
}

export async function postMeasureComment(target: MeasureDiscussionTarget, id: string, body: string, mentionIds: string[]) {
  const { user } = await requireSession();
  const where = discussionWhere(target);
  const { projectId, versionId, diagramId } = where;
  const draft = parseMeasureComment(body, mentionIds);
  if (!draft || !isMeasureCommentId(id)) return { status: 'invalid' } as const;
  await assertProjectWriteAccess(projectId, user.id);

  return withProjectReleaseLock(projectId, async (tx) => {
    const author = await findProjectAssignee(projectId, user.id, tx);
    if (!author) throw new Error('Project not found');
    const existing = await tx.measureComment.findUnique({ where: { id, ...where, authorUserId: user.id }, select: commentSelect });
    if (existing) return { status: 'saved', entry: presentComment(existing) } as const;
    const active = await tx.projectVersion.findUnique({ where: { id: versionId, projectId, status: 'active' }, select: { id: true } });
    if (!active) return { status: 'version-changed' } as const;

    const diagram = await readLockedWorkingDiagram(tx, { projectId, diagramId });
    if (!diagram || !hasMeasure(diagram.nodes, target)) return { status: 'missing' } as const;

    const recipients = draft.mentionIds.length ? await tx.user.findMany({
      where: { ...assignableProjectMember(projectId), id: { in: draft.mentionIds, not: user.id } }, select: { id: true, name: true },
    }) : [];
    if (recipients.length !== draft.mentionIds.length) return { status: 'invalid-mentions' } as const;
    const record = await tx.measureComment.create({
      data: {
        id, ...where, body: draft.body, authorUserId: user.id, authorName: author.name,
        mentions: { create: recipients.map(({ id: userId, name }) => ({ userId, displayName: name })) },
      },
      select: commentSelect,
    });
    return { status: 'saved', entry: presentComment(record) } as const;
  });
}

async function unreadMentionWhere(userId: string): Promise<Prisma.MeasureCommentMentionWhereInput> {
  const visible = await visibleProjectIds(userId);
  return {
    userId, readAt: null,
    comment: {
      ...(visible !== null && { projectId: { in: visible } }),
      project: { diagrams: { some: { deletedAt: null } } },
      OR: [{ version: { status: 'frozen' } }, { version: { status: 'active' }, diagram: { deletedAt: null } }],
    },
  };
}

export async function listMyMeasureMentions() {
  const { user } = await requireSession();
  const records = await prisma.measureCommentMention.findMany({
    where: await unreadMentionWhere(user.id), take: mentionPageSize + 1,
    orderBy: [{ comment: { createdAt: 'desc' } }, { commentId: 'desc' }],
    select: {
      comment: { select: {
        id: true, diagramId: true, componentId: true, measureId: true, versionId: true, authorName: true, body: true,
        diagram: { select: { deletedAt: true } },
        project: { select: { name: true, diagrams: { where: { deletedAt: null }, orderBy: { id: 'asc' }, take: 1, select: { id: true } } } },
      } },
    },
  });
  return {
    hasMore: records.length > mentionPageSize,
    entries: records.slice(0, mentionPageSize).flatMap(({ comment }) => {
      const dashboardDiagramId = comment.diagram.deletedAt ? comment.project.diagrams[0]?.id : comment.diagramId;
      if (!dashboardDiagramId) return [];
      const text = comment.body.replace(/\s+/g, ' ');
      return [{
        id: comment.id, projectName: comment.project.name, authorName: comment.authorName,
        preview: text.length > 160 ? text.slice(0, 159) + '…' : text,
        href: measureWorklistHref(comment, { dashboardDiagramId, versionId: comment.versionId, commentId: comment.id }),
      }];
    }),
  };
}

export async function dismissMyMeasureMention(commentId: string) {
  const { user } = await requireSession();
  if (!isMeasureCommentId(commentId)) throw new Error('Invalid mention');
  await prisma.measureCommentMention.updateMany({
    where: { ...await unreadMentionWhere(user.id), commentId }, data: { readAt: new Date() },
  });
}
