'use server';

import { assertProjectWriteAccess, assignableProjectMember } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function getProjectAssignees(projectId: string) {
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  return prisma.user.findMany({
    where: assignableProjectMember(projectId),
    select: { id: true, name: true, email: true },
    orderBy: [{ name: 'asc' }, { email: 'asc' }],
  });
}
