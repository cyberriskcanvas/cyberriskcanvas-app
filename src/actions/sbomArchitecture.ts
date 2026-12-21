'use server';

import type { Server } from 'socket.io';
import { assertProjectAccess } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { readFrozenCiTestRuns } from '@/lib/ciTestStatus';
import { readFrozenDiagramSnapshots, readReleaseDiagrams } from '@/lib/releaseDiagrams';
import { canLinkSbomPackage, describeSbomArchitecture, parseSbomDeploymentKey, sbomDeploymentKey, setSbomComponentKey } from '@/utils/sbomArchitecture';

const isId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200;

export async function getSbomArchitecture(projectId: string, versionId: string) {
  if (!isId(projectId) || !isId(versionId)) return null;
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const version = await prisma.projectVersion.findFirst({
    where: { projectId, id: versionId, status: { in: ['active', 'frozen'] } },
    select: { id: true, status: true, frozenCiTestRuns: true },
  });
  if (!version) return null;

  const [diagrams, ciLatest] = version.status === 'active' ? await Promise.all([
    readReleaseDiagrams(projectId), readCiTestRuns(projectId, versionId),
  ]) : [await readFrozenDiagramSnapshots(projectId, [versionId]), readFrozenCiTestRuns(version.frozenCiTestRuns)];
  const components = describeSbomArchitecture(diagrams, ciLatest);
  const linkedKeys = [...new Set(components.flatMap((component) => component.keys))];
  const inventoryKeys = [...new Set(linkedKeys.flatMap((key) => parseSbomDeploymentKey(key)?.key ?? []))];
  const present = linkedKeys.length ? await prisma.projectSbomComponent.findMany({
    where: { projectId, versionId, key: { in: inventoryKeys } },
    select: { key: true, version: true }, distinct: ['key', 'version'],
  }) : [];
  const currentKeys = new Set(present.map(({ key, version }) => sbomDeploymentKey(key, version)));
  // The version may have been frozen while the live context was being read.
  if (version.status === 'active' && !await prisma.projectVersion.findFirst({
    where: { id: versionId, projectId, status: 'active' }, select: { id: true },
  })) return null;
  return {
    versionId, editable: version.status === 'active',
    snapshotAvailable: version.status === 'active' || diagrams.length > 0,
    components, missingKeys: linkedKeys.filter((key) => !currentKeys.has(key)).sort(),
  };
}

type LinkResult = { status: 'saved'; keys: string[] } |
  { status: 'invalid' | 'missing' | 'version-changed' | 'package-missing' };

export async function saveSbomComponentLink(input: ComponentEditTarget & {
  key: string;
  linked: boolean;
}): Promise<LinkResult> {
  if (!input || ![input.diagramId, input.versionId, input.componentId].every(isId) ||
      typeof input.linked !== 'boolean') return { status: 'invalid' };
  const key = parseSbomDeploymentKey(input.key);
  if (!key) return { status: 'invalid' };

  const result = await editActiveComponent<LinkResult>(input, async (data, _user, _requirements, { tx, nodeType }) => {
    if (!canLinkSbomPackage(nodeType)) return { result: { status: 'invalid' } };
    if (input.linked && !await tx.projectSbomComponent.findFirst({
      where: { versionId: input.versionId, key: key.key, version: key.version }, select: { id: true },
    })) return { result: { status: 'package-missing' } };
    const keys = setSbomComponentKey(data.sbomComponentKeys, input.key, input.linked);
    return { result: { status: 'saved', keys }, patch: { sbomComponentKeys: keys } };
  });
  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('sbom-links-saved', { componentId: input.componentId, keys: result.keys });
  }
  return result;
}
