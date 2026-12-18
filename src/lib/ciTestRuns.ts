import { prisma } from './db';
import { latestRunsPerSourcePart, runFails } from './ciGate';
import { projectFailOn } from './ciGateRun';
import type { CiLatest } from './ciTestStatus';

export async function readCiTestRuns(projectId: string, versionId: string): Promise<CiLatest[]> {
  const [failOn, runs] = await Promise.all([
    projectFailOn(projectId),
    prisma.ciRun.findMany({
      where: { versionId, version: { projectId } },
      select: { source: true, part: true, result: true, metrics: true, createdAt: true },
    }),
  ]);
  return latestRunsPerSourcePart(runs).map((run) => ({
    source: run.source, result: runFails(run, failOn) ? 'findings' : 'ok',
  }));
}
