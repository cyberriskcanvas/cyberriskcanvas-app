import { prisma } from './db';
import { readCiTestRuns } from './ciTestRuns';
import { docsReady } from './journeyData';
import { getOrg } from './organisationStore';
import { readMeasureDiagrams } from './releaseDiagrams';
import { withProjectReleaseLock } from './releaseLock';
import { portfolioIndicators, type PortfolioSnapshotRow } from '@/utils/portfolio';
import { addCalendarDays } from '@/utils/measurePlanning';
import { riskPlanningDate } from '@/utils/riskPlanning';

export async function writePortfolioSnapshots(now = new Date()) {
  const dayKey = now.toISOString().slice(0, 10);
  const day = new Date(dayKey);
  const projects = await prisma.project.findMany({
    where: { versions: { some: { status: 'active' } }, portfolioSnapshots: { none: { day } } },
    select: {
      id: true, name: true, craClass: true, intendedPurpose: true, supportPeriodEnd: true, supportPeriodRationale: true,
      docData: true, operatingProfile: true,
      versions: { where: { status: 'active' }, orderBy: { number: 'desc' }, take: 1, select: { id: true } },
    },
  });
  if (!projects.length) return 0;
  const org = await getOrg();
  let count = 0;
  for (const project of projects) {
    const version = project.versions[0];
    if (!version) continue;
    try {
      count += await withProjectReleaseLock(project.id, async (tx) => {
        const active = await tx.projectVersion.findFirst({ where: { id: version.id, projectId: project.id, status: 'active' },
          select: { _count: { select: { sboms: true } } } });
        if (!active) return 0;
        const diagrams = await readMeasureDiagrams([project.id], tx);
        const ci = await readCiTestRuns(project.id, version.id, tx);
        const docs = docsReady(project, org.contactDetails, org.name || org.publisherName);
        const indicators = portfolioIndicators(diagrams, ci, dayKey, docs.annexII && docs.declaration, active._count.sboms > 0);
        const result = await tx.portfolioSnapshot.createMany({ data: { projectId: project.id, day, ...indicators }, skipDuplicates: true });
        return result.count;
      });
    } catch (error) {
      console.error('[portfolio-snapshots]', project.id, error instanceof Error ? error.message : error);
    }
  }
  return count;
}

export async function readPortfolioSnapshots(projectIds: string[]): Promise<PortfolioSnapshotRow[]> {
  if (!projectIds.length) return [];
  const today = riskPlanningDate();
  const snapshots = await prisma.portfolioSnapshot.findMany({
    where: { projectId: { in: projectIds }, day: { gte: new Date(addCalendarDays(today, -29)), lte: new Date(today) } },
    orderBy: { day: 'desc' },
  });
  return snapshots.map(({ day, ...row }) => ({ ...row, day: day.toISOString().slice(0, 10) }));
}
