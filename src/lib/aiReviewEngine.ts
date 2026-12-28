import type { Prisma } from '@/generated/prisma/client';
import { prisma } from './db';

export type AiReviewKind = 'requirement' | 'architecture' | 'risk' | 'release-impact' | 'management';

const LIST_LIMIT = 10;
const MAX_STORED_PER_TARGET = 25;

export const aiReviewSelect = {
  id: true,
  basis: true,
  model: true,
  content: true,
  createdAt: true,
  decision: true,
  decisionNote: true,
  reviewedBy: true,
  reviewedAt: true,
} satisfies Prisma.AiReviewSelect;

export type AiReviewMetadata = Omit<Prisma.AiReviewGetPayload<{ select: typeof aiReviewSelect }>, 'basis' | 'content'> & {
  stale: boolean;
};

type ScopeInput = {
  projectId: string;
  kind: AiReviewKind;
  targetKey: string;
  versionId?: string | null;
  diagramId?: string | null;
};

function whereScope(scope: ScopeInput): Prisma.AiReviewWhereInput {
  return {
    projectId: scope.projectId,
    kind: scope.kind,
    targetKey: scope.targetKey,
    ...(scope.versionId !== undefined && { versionId: scope.versionId }),
    ...(scope.diagramId !== undefined && { diagramId: scope.diagramId }),
  };
}

export async function listAiReviews<Content extends object>(
  scope: ScopeInput,
  { checkStale, currentBasis }: { checkStale: boolean; currentBasis?: string | null },
  db: Prisma.TransactionClient = prisma,
): Promise<Array<AiReviewMetadata & Content>> {
  const rows = await db.aiReview.findMany({
    where: whereScope(scope),
    take: LIST_LIMIT,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: aiReviewSelect,
  });
  return rows.map(({ basis, content, ...row }) => ({
    ...row,
    ...(content as unknown as Content),
    stale: checkStale && basis !== currentBasis,
  }));
}

export async function saveAiReview(
  tx: Prisma.TransactionClient,
  scope: ScopeInput,
  data: { basis: string; model: string; content: Prisma.InputJsonValue },
): Promise<void> {
  await tx.aiReview.create({
    data: {
      projectId: scope.projectId,
      kind: scope.kind,
      targetKey: scope.targetKey,
      ...(scope.versionId ? { versionId: scope.versionId } : {}),
      ...(scope.diagramId ? { diagramId: scope.diagramId } : {}),
      basis: data.basis,
      model: data.model,
      content: data.content,
    },
  });
  const overflow = await tx.aiReview.findMany({
    where: whereScope(scope),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: MAX_STORED_PER_TARGET,
    select: { id: true },
  });
  if (overflow.length) {
    await tx.aiReview.deleteMany({ where: { id: { in: overflow.map(({ id }) => id) } } });
  }
}

export async function decideAiReview(
  tx: Prisma.TransactionClient,
  scope: ScopeInput,
  params: {
    id: string;
    user: { id: string; name?: string | null; email?: string | null };
    update: { decision: 'accepted' | 'dismissed'; decisionNote: string };
    currentBasis: string | null;
    requireFreshContext?: boolean;
    audit: { action: string; targetType: string; targetId: string; details: Prisma.InputJsonObject };
  },
): Promise<'saved' | 'stale'> {
  const row = await tx.aiReview.findFirst({
    where: { id: params.id, ...whereScope(scope) },
    select: { basis: true, decision: true },
  });
  if (!row || row.decision) return 'stale';
  if (params.requireFreshContext !== false && !params.currentBasis) return 'stale';
  if (params.update.decision === 'accepted' && (!params.currentBasis || row.basis !== params.currentBasis)) {
    return 'stale';
  }
  const reviewedAt = new Date();
  await tx.aiReview.update({
    where: { id: params.id },
    data: {
      ...params.update,
      reviewedById: params.user.id,
      reviewedBy: params.user.name || params.user.email || params.user.id,
      reviewedAt,
    },
  });
  await tx.auditLogEntry.create({
    data: {
      action: params.audit.action,
      actorId: params.user.id,
      targetType: params.audit.targetType,
      targetId: params.audit.targetId,
      createdAt: reviewedAt,
      details: params.audit.details,
    },
  });
  return 'saved';
}
