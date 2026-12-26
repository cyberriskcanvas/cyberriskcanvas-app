'use server';

import { assignableProjectMember, assertProjectAccess, assertProjectWriteAccess, canWriteProject } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { sanitizeDisclosure, sanitizeDisclosureEvent } from '@/lib/disclosure';
import type { Prisma } from '@/generated/prisma/client';

export async function listDisclosures(projectId: string) {
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [project, canWrite, members, cases] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { name: true } }),
    canWriteProject(projectId, user.id),
    prisma.user.findMany({ where: assignableProjectMember(projectId), select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } }),
    prisma.disclosureCase.findMany({ where: { projectId }, orderBy: { receivedAt: 'desc' },
      include: { events: { orderBy: { sequence: 'desc' } } } }),
  ]);
  return { projectName: project.name, canWrite, members: members.map(({ id, name, email }) => ({ id, name: name || email })), cases };
}

async function validateDetails(projectId: string, raw: unknown) {
  const details = sanitizeDisclosure(raw);
  if (!details) return null;
  if (details.ownerId && !await prisma.user.findFirst({
    where: { id: details.ownerId, ...assignableProjectMember(projectId) }, select: { id: true },
  })) return null;
  return details;
}

export async function createDisclosure(projectId: string, input: unknown) {
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  const details = await validateDetails(projectId, input);
  if (!details) return { status: 'invalid' } as const;
  const { id } = await prisma.disclosureCase.create({
    data: { ...details, projectId, events: { create: { sequence: 0, kind: 'intake', note: details.summary, author: user.name || user.email || user.id } } },
    select: { id: true },
  });
  return { status: 'saved', id } as const;
}

export async function updateDisclosure(projectId: string, id: string, revision: number, change: 'details' | 'event', input: unknown) {
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  if (typeof id !== 'string' || !id || !Number.isInteger(revision) || revision < 0 || revision >= 2_147_483_647) return { status: 'invalid' } as const;
  const where: Prisma.DisclosureCaseWhereInput = { id, projectId, revision, closedAt: null };
  let data: Prisma.DisclosureCaseUpdateManyMutationInput = { revision: { increment: 1 } };
  let event: ReturnType<typeof sanitizeDisclosureEvent> = null;

  if (change === 'details') {
    const details = await validateDetails(projectId, input);
    if (!details) return { status: 'invalid' } as const;
    data = { ...data, ...details };
  } else if (change === 'event') {
    event = sanitizeDisclosureEvent(input);
    if (!event) return { status: 'invalid' } as const;
    if (event.kind === 'close') data.closedAt = new Date();
    if (event.kind === 'reopen') {
      where.closedAt = { not: null };
      data.closedAt = null;
    }
  } else return { status: 'invalid' } as const;

  return prisma.$transaction(async (tx) => {
    const changed = await tx.disclosureCase.updateMany({ where, data });
    if (!changed.count) return { status: 'stale' } as const;
    if (event) await tx.disclosureEvent.create({
      data: { ...event, caseId: id, sequence: revision + 1, author: user.name || user.email || user.id },
    });
    return { status: 'saved' } as const;
  });
}
