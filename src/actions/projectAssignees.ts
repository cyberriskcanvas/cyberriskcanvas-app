'use server';

import { assertProjectWriteAccess, listProjectAssignees } from '@/lib/access';
import { requireSession } from '@/lib/auth';

export async function getProjectAssignees(projectId: string) {
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  return listProjectAssignees(projectId);
}
