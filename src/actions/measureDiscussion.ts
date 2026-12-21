'use server';

import { assertProjectAccess, assertProjectWriteAccess, assignableProjectMember, canWriteProject } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readBufferedDiagramPatches } from '@/lib/redis';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode } from '@/types';
import { isDiscussionId, isMeasureCommentId, parseMeasureComment, type DiscussionCursor, type MeasureDiscussionTarget } from '@/utils/measureDiscussion';
import { measureWorklistHref } from '@/utils/measurePlanning';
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
  if (!isMeasureCommentId(before.id) || typeof before.createdAt !== 'string' || before.createdAt.length !== 24) {
    throw new Error('Invalid discussion cursor');
  }
  const date = new Date(before.createdAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== before.createdAt) throw new Error('Invalid discussion cursor');
  return { OR: [{ createdAt: { lt: date } }, { createdAt: date, id: { lt: before.id } }] };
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
    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    const diagram = await prisma.diagram.findUnique({ where: { id: diagramId, projectId, deletedAt: null }, select: { nodes: true } });
    if (!diagram || !hasMeasure(pending?.nodes ?? diagram.nodes, target)) return null;
    if (!await prisma.projectVersion.findUnique({ where: { id: versionId, projectId, status: 'active' }, select: { id: true } })) return null;
  } else return null;

  const canPost = version.status === 'active' && await canWriteProject(projectId, user.id);
  const [records, focused, members] = await Promise.all([
    prisma.measureComment.findMany({
      where: { ...where, ...olderComments(before) }, select: commentSelect, orderBy: commentOrder, take: discussionPageSize + 1,
    }),
    isMeasureCommentId(focusId) && !before ? prisma.measureComment.findUnique({ where: { id: focusId, ...where }, select: commentSelect }) : null,
    canPost && !before ? prisma.user.findMany({
      where: { ...assignableProjectMember(projectId), id: { not: user.id } }, select: { id: true, name: true, email: true },
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
    }) : [],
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
    const author = await tx.user.findFirst({ where: { ...assignableProjectMember(projectId), id: user.id }, select: { name: true } });
    if (!author) throw new Error('Project not found');
    const existing = await tx.measureComment.findUnique({ where: { id, ...where, authorUserId: user.id }, select: commentSelect });
    if (existing) return { status: 'saved', entry: presentComment(existing) } as const;
    const active = await tx.projectVersion.findUnique({ where: { id: versionId, projectId, status: 'active' }, select: { id: true } });
    if (!active) return { status: 'version-changed' } as const;

    // Serialize the target check with canvas saves and diagram deletion in the release transaction.
    const [diagram] = await tx.$queryRaw<{ nodes: unknown }[]>`SELECT nodes FROM diagrams WHERE id = ${diagramId} AND "projectId" = ${projectId} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!diagram) return { status: 'missing' } as const;
    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    if (!hasMeasure(pending?.nodes ?? diagram.nodes, target)) return { status: 'missing' } as const;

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
