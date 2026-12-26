import { prisma } from './db';
import { latestRunsPerSourcePart, runFails } from './ciGate';
import { projectFailOn } from './ciGateRun';
import type { CiLatest } from './ciTestStatus';
import type { Prisma } from '@/generated/prisma/client';

export async function readCiTestRuns(
  projectId: string, versionId: string, database: Pick<Prisma.TransactionClient, 'project' | 'ciRun'> = prisma,
): Promise<CiLatest[]> {
  const [failOn, runs] = await Promise.all([
    projectFailOn(projectId, database),
    database.ciRun.findMany({
      where: { versionId, version: { projectId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { source: true, part: true, result: true, metrics: true, createdAt: true },
    }),
  ]);
  return latestRunsPerSourcePart(runs).map((run) => ({
    source: run.source, result: runFails(run, failOn) ? 'findings' : 'ok',
  }));
}
