import type { Prisma } from '@/generated/prisma/client';
import type { DiagramEdge, DiagramNode } from '@/types';
import { readSecurityRequirements, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { buildReleaseImpact, parseReleaseImpactKey, type ReleaseImpactItem } from '@/utils/releaseImpact';
import { readFrozenCiTestRuns, type CiLatest } from './ciTestStatus';
import { readReleaseCompliance } from './releaseCompliance';
import { readFrozenDiagramSnapshots, type ReleaseDiagrams } from './releaseDiagrams';
import type { OperatingProfile } from './protectionProfile';

function normalizeDiagrams(diagrams: readonly Pick<ReleaseDiagrams[number], 'id' | 'name' | 'nodes' | 'edges'>[]) {
  return diagrams.map(({ id, name, nodes, edges }) => ({
    id, name, nodes: Array.isArray(nodes) ? nodes as DiagramNode[] : [],
    edges: Array.isArray(edges) ? edges as DiagramEdge[] : [],
  }));
}

export async function recordReleaseImpact(
  tx: Prisma.TransactionClient, release: { id: string; projectId: string; number: number },
  snapshots: ReleaseDiagrams, requirements: ProductSecurityRequirement[], ciLatest: CiLatest[],
  operatingProfile: OperatingProfile | null,
) {
  const prior = await tx.projectVersion.findFirst({
    where: { projectId: release.projectId, number: { lt: release.number }, status: 'frozen' },
    orderBy: { number: 'desc' },
    select: { id: true, number: true, securityRequirements: true, frozenCiTestRuns: true, complianceSnapshot: true },
  });
  const previous = prior ? await readFrozenDiagramSnapshots(release.projectId, [prior.id], tx) : [];
  let items: ReleaseImpactItem[] = [];
  if (prior && previous.length) {
    items = buildReleaseImpact({
      diagrams: normalizeDiagrams(previous), ciLatest: readFrozenCiTestRuns(prior.frozenCiTestRuns),
      requirements: readSecurityRequirements(prior.securityRequirements), sboms: [],
      operatingProfile: readReleaseCompliance(prior.complianceSnapshot)?.operatingProfile,
    }, { diagrams: normalizeDiagrams(snapshots), ciLatest, requirements, sboms: [], operatingProfile });
    const files = items.filter(({ kind }) => kind === 'evidence');
    if (files.length) {
      const byId = new Map<string, ReleaseImpactItem>();
      for (const item of files) {
        const parsed = parseReleaseImpactKey(item.id);
        if (parsed?.[1]) byId.set(parsed[1], item);
      }
      const names = byId.size ? await tx.measureEvidence.findMany({
        where: { projectId: release.projectId, id: { in: [...byId.keys()] }, diagram: { projectId: release.projectId } },
        select: { id: true, name: true },
      }) : [];
      for (const { id, name } of names) {
        const item = byId.get(id);
        if (item) item.label = name;
      }
    }
  }
  await tx.releaseImpact.create({
    data: {
      versionId: release.id, baselineNumber: prior?.number ?? null,
      status: prior ? (previous.length ? 'ready' : 'missing-baseline') : 'first-release',
      items,
    },
  });
}
