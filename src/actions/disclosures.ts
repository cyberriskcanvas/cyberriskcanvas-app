'use server';

import { assertProjectAccess, assertProjectWriteAccess, canWriteProject, findProjectAssignee, listProjectAssignees } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { sanitizeDisclosure, sanitizeDisclosureEvent } from '@/lib/disclosure';
import type { Prisma } from '@/generated/prisma/client';
import { isRecordId } from '@/utils/validation';

export async function listDisclosures(projectId: string) {
  if (!isRecordId(projectId)) throw new Error('Invalid product');
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [project, canWrite, members, cases] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { name: true } }),
    canWriteProject(projectId, user.id),
    listProjectAssignees(projectId),
    prisma.disclosureCase.findMany({ where: { projectId }, orderBy: { receivedAt: 'desc' },
      include: { events: { orderBy: { sequence: 'desc' } } } }),
  ]);
  return { projectName: project.name, canWrite, members: members.map(({ id, name, email }) => ({ id, name: name || email })), cases };
}

async function validateDetails(
  db: Prisma.TransactionClient, projectId: string, raw: unknown, preservedOwnerId?: string | null,
) {
  const details = sanitizeDisclosure(raw);
  if (!details) return null;
  if (details.ownerId && details.ownerId !== preservedOwnerId) {
    if (!await findProjectAssignee(projectId, details.ownerId, db)) return null;
  }
  return details;
}

export async function createDisclosure(projectId: string, input: unknown) {
  if (!isRecordId(projectId)) return { status: 'invalid' } as const;
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  return prisma.$transaction(async (tx) => {
    const details = await validateDetails(tx, projectId, input);
    if (!details) return { status: 'invalid' } as const;
    const { id } = await tx.disclosureCase.create({
      data: { ...details, projectId, events: { create: { sequence: 0, kind: 'intake', note: details.summary, author: user.name || user.email || user.id } } },
      select: { id: true },
    });
    return { status: 'saved', id } as const;
  });
}

export async function updateDisclosure(projectId: string, id: string, revision: number, change: 'details' | 'event', input: unknown) {
  if (!isRecordId(projectId) || !isRecordId(id) || !Number.isInteger(revision) || revision < 0 || revision >= 2_147_483_647) {
    return { status: 'invalid' } as const;
  }
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);

  if (change !== 'details' && change !== 'event') return { status: 'invalid' } as const;
  const event = change === 'event' ? sanitizeDisclosureEvent(input) : null;
  if (change === 'event' && !event) return { status: 'invalid' } as const;

  return prisma.$transaction(async (tx) => {
    const where: Prisma.DisclosureCaseWhereInput = { id, projectId, revision, closedAt: null };
    let data: Prisma.DisclosureCaseUpdateManyMutationInput = { revision: { increment: 1 } };

    if (change === 'details') {
      const existing = await tx.disclosureCase.findFirst({
        where: { id, projectId, revision, closedAt: null }, select: { ownerId: true },
      });
      if (!existing) return { status: 'stale' } as const;
      const details = await validateDetails(tx, projectId, input, existing.ownerId);
      if (!details) return { status: 'invalid' } as const;
      data = { ...data, ...details };
    } else if (event) {
      if (event.kind === 'close') data.closedAt = new Date();
      if (event.kind === 'reopen') {
        where.closedAt = { not: null };
        data.closedAt = null;
      }
    }

    const changed = await tx.disclosureCase.updateMany({ where, data });
    if (!changed.count) return { status: 'stale' } as const;
    if (event) await tx.disclosureEvent.create({
      data: { ...event, caseId: id, sequence: revision + 1, author: user.name || user.email || user.id },
    });
    return { status: 'saved' } as const;
  });
}
