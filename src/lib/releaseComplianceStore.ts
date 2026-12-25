import type { Prisma } from '@/generated/prisma/client';
import { prisma } from './db';
import { captureReleaseCompliance } from './releaseCompliance';

export async function readProductCompliance(projectId: string, database: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma) {
  // Read both levels at one point in time, including on installations without an organisation row yet.
  const [values] = await database.$queryRaw<{ organisationChecklist: unknown; projectChecklist: unknown; operatingProfile: unknown }[]>`
    SELECT o."craChecklist" AS "organisationChecklist", p."craChecklist" AS "projectChecklist", p."operatingProfile"
    FROM projects p
    LEFT JOIN organisation o ON o.id = ${'org'}
    WHERE p.id = ${projectId}
  `;
  if (!values) throw new Error('Project not found');
  return captureReleaseCompliance(values.organisationChecklist, values.projectChecklist, values.operatingProfile);
}
