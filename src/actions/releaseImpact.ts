'use server';

import { assertProjectAccess, assertProjectWriteAccess, canWriteProject, findProjectAssignee } from '@/lib/access';
import { audit } from '@/lib/audit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { ReleaseImpactDecision, ReleaseImpactItem } from '@/utils/releaseImpact';
import { isRecordId } from '@/utils/validation';

type StoredDecision = ReleaseImpactDecision & { reviewerId: string };

function itemIdentifier(value: unknown) {
  return typeof value === 'string' && value.length > 0 && value.length <= 2000 && !value.includes('\0');
}

export async function getReleaseImpact(projectId: string, versionId?: string) {
  if (!isRecordId(projectId) || (versionId !== undefined && !isRecordId(versionId))) throw new Error('Invalid release');
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [versions, writable] = await Promise.all([
    prisma.projectVersion.findMany({
      where: { projectId, status: 'frozen' }, orderBy: { number: 'desc' },
      select: { id: true, number: true, label: true },
    }),
    canWriteProject(projectId, user.id),
  ]);
  const selected = versionId ? versions.find(({ id }) => id === versionId) : versions[0];
  const impact = selected && await prisma.releaseImpact.findUnique({
    where: { versionId: selected.id, version: { projectId, status: 'frozen' } },
    select: { status: true, baselineNumber: true, items: true, reviews: true },
  });
  return { versions, versionId: selected?.id, writable, impact: impact ? {
    status: impact.status, baselineNumber: impact.baselineNumber,
    items: impact.items as ReleaseImpactItem[],
    reviews: (impact.reviews as StoredDecision[]).map(({ itemId, note, reviewer, reviewedAt }) => ({ itemId, note, reviewer, reviewedAt })),
  } : null };
}

export async function completeReleaseImpact(projectId: string, versionId: string, itemId: string, note: string) {
  if (!isRecordId(projectId) || !isRecordId(versionId) || !itemIdentifier(itemId) ||
      typeof note !== 'string' || !note.trim() || note.length > 2000 || note.includes('\0')) return 'invalid' as const;
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  let recorded = false;
  const outcome = await withProjectReleaseLock(projectId, async (tx) => {
    const actor = await findProjectAssignee(projectId, user.id, tx);
    if (!actor) return 'invalid' as const;
    const release = await tx.releaseImpact.findUnique({
      where: { versionId, version: { projectId, status: 'frozen' } },
      select: { items: true, reviews: true },
    });
    if (!release || !(release.items as ReleaseImpactItem[]).some(({ id }) => id === itemId)) return 'invalid' as const;
    const reviews = release.reviews as StoredDecision[];
    const existing = reviews.find((review) => review.itemId === itemId);
    if (existing) return existing.reviewerId === user.id && existing.note === note.trim() ? 'saved' as const : 'reviewed' as const;
    const review = { itemId, note: note.trim(), reviewerId: user.id, reviewer: actor.name || actor.email,
      reviewedAt: new Date().toISOString() };
    await tx.releaseImpact.update({ where: { versionId }, data: { reviews: [...reviews, review] } });
    recorded = true;
    return 'saved' as const;
  });
  if (recorded) {
    audit({
      action: 'release_impact.complete',
      actorId: user.id,
      actorEmail: user.email,
      targetType: 'version',
      targetId: versionId,
      details: { projectId, itemId },
    });
  }
  return outcome;
}
