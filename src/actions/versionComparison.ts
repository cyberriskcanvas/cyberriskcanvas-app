'use server';

import { assertProjectAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readReleaseDiagrams } from '@/lib/releaseDiagrams';
import type { DiagramEdge, DiagramNode } from '@/types';
import { compareVersionSnapshots, type VersionComparison, type VersionDiagram } from '@/utils/projectVersionDiff';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';

type VersionLabel = { id: string; number: number; label: string; status: string };
type Result = { status: 'ok'; comparison: VersionComparison; base: VersionLabel; target: VersionLabel } |
  { status: 'invalid' | 'version-changed' };

function toDiagram(id: string, name: string, nodes: unknown, edges: unknown): VersionDiagram {
  return {
    id, name,
    nodes: Array.isArray(nodes) ? nodes as DiagramNode[] : [],
    edges: Array.isArray(edges) ? edges as DiagramEdge[] : [],
  };
}

export async function compareProjectVersions(projectId: string, baseId: string, targetId: string): Promise<Result> {
  if ([projectId, baseId, targetId].some((id) => typeof id !== 'string' || id.length === 0 || id.length > 200) || baseId === targetId) {
    return { status: 'invalid' };
  }
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);

  const versions = await prisma.projectVersion.findMany({
    where: { projectId, id: { in: [baseId, targetId] }, status: { in: ['active', 'frozen'] } },
    select: {
      id: true, number: true, label: true, status: true, securityRequirements: true,
      sboms: {
        orderBy: { uploadedAt: 'desc' },
        select: { part: true, components: { select: { name: true, version: true, purl: true, licenses: true, direct: true } } },
      },
    },
  });
  const base = versions.find(({ id }) => id === baseId);
  const target = versions.find(({ id }) => id === targetId);
  if (!base || !target) return { status: 'invalid' };
  const active = versions.find(({ status }) => status === 'active');
  const [frozen, live] = await Promise.all([
    prisma.diagramVersion.findMany({
      where: {
        projectVersionId: { in: versions.filter(({ status }) => status === 'frozen').map(({ id }) => id) },
        diagram: { projectId },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { projectVersionId: true, diagramId: true, diagram: { select: { name: true } }, nodes: true, edges: true },
    }),
    active ? readReleaseDiagrams(projectId) : [],
  ]);
  if (active && !await prisma.projectVersion.findFirst({ where: { id: active.id, projectId, status: 'active' }, select: { id: true } })) {
    return { status: 'version-changed' };
  }

  function side(version: (typeof versions)[number]) {
    const snapshots = frozen.filter((entry) => entry.projectVersionId === version.id);
    // Older versions can have multiple snapshots of a diagram. Keep the latest one.
    const knownDiagrams = new Set<string>();
    const diagrams = version.status === 'active'
      ? live.map((entry) => toDiagram(entry.id, entry.name, entry.nodes, entry.edges))
      : snapshots.length ? snapshots.flatMap((entry) => {
        if (knownDiagrams.has(entry.diagramId)) return [];
        knownDiagrams.add(entry.diagramId);
        return [toDiagram(entry.diagramId, entry.diagram.name, entry.nodes, entry.edges)];
      }) : null;
    // Imports normally replace an SBOM per part. Older data can contain duplicate uploads.
    const parts = new Set<string>();
    const sboms = version.sboms.filter(({ part }) => {
      if (parts.has(part)) return false;
      parts.add(part);
      return true;
    });
    return { diagrams, sboms, requirements: readSecurityRequirements(version.securityRequirements) };
  }
  const label = ({ id, number, label, status }: VersionLabel) => ({ id, number, label, status });
  return { status: 'ok', comparison: compareVersionSnapshots(side(base), side(target)), base: label(base), target: label(target) };
}
