'use server';

import { assertDiagramAccess, assignableProjectMember, canWriteProject } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { readFrozenCiTestRuns, type CiLatest } from '@/lib/ciTestStatus';
import { prisma } from '@/lib/db';
import { iecLevelBasisScopes } from '@/lib/iecSecurityLevels';
import { readBufferedDiagramPatches } from '@/lib/redis';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { DiagramEdge, DiagramNode } from '@/types';
import { validConduitId } from '@/utils/iecConduits';
import { iecCategory, iecLevelKey, iecScopeType, readIecLevelDraft, type IecLevelScope } from '@/utils/iecSecurityLevels';

function assessableScopes(diagram: { nodes: unknown; edges: unknown }, runs: CiLatest[]) {
  return Array.isArray(diagram.nodes) && Array.isArray(diagram.edges)
    ? iecLevelBasisScopes(diagram.nodes as DiagramNode[], diagram.edges as DiagramEdge[], runs) : [];
}

export async function getIecSecurityLevels(diagramId: string, versionId?: string) {
  if (!validConduitId(diagramId) || (versionId !== undefined && !validConduitId(versionId))) return null;
  const { user } = await requireSession();
  await assertDiagramAccess(diagramId, user.id);
  const diagram = await prisma.diagram.findUnique({
    where: { id: diagramId, deletedAt: null, project: { iec62443: true } }, select: { projectId: true },
  });
  if (!diagram) return null;
  const { projectId } = diagram;
  const versions = await prisma.projectVersion.findMany({
    where: { projectId, OR: [{ status: 'active' }, { status: 'frozen', diagramSnapshots: { some: { diagramId } } }] },
    select: { id: true, number: true, label: true, status: true }, orderBy: { number: 'desc' },
  });
  const version = versionId ? versions.find(({ id }) => id === versionId) : versions.find(({ status }) => status === 'active');
  if (!version) return { versions, version: null, scopes: [], canEdit: false };
  const frozen = version.status === 'frozen';
  const [graph, runs, records, canEdit] = await Promise.all([
    frozen ? prisma.diagramVersion.findFirst({
      where: { projectVersionId: version.id, diagramId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { nodes: true, edges: true },
    }) : readWorkingGraph(diagramId),
    frozen ? prisma.projectVersion.findUnique({ where: { id: version.id }, select: { frozenCiTestRuns: true } })
      .then((row) => readFrozenCiTestRuns(row?.frozenCiTestRuns) ?? []) : readCiTestRuns(projectId, version.id),
    prisma.iecLevelAssessment.findMany({ where: { projectId, versionId: version.id, diagramId } }),
    !frozen && canWriteProject(projectId, user.id),
  ]);
  if (!frozen && !await prisma.projectVersion.findUnique({ where: { id: version.id, status: 'active' }, select: { id: true } })) {
    return { versions, version: null, scopes: [], canEdit: false };
  }
  const byScope = new Map(records.map((record) => [iecLevelKey(record), record]));
  const scopes: IecLevelScope[] = (graph ? assessableScopes(graph, runs) : []).map((scope) => ({
    ...scope, rows: scope.rows.map((row) => {
      const stored = byScope.get(iecLevelKey({ ...scope, category: row.category }));
      const draft = readIecLevelDraft(stored);
      const record = stored && draft ? {
        ...draft, revision: stored.revision, assessorName: stored.assessorName, assessedAt: stored.assessedAt.toISOString(),
        stale: frozen ? stored.staleAtFreeze ?? stored.basis !== row.basis : stored.basis !== row.basis,
      } : null;
      return { ...row, record };
    }),
  }));
  return { versions, version, scopes, canEdit };
}

async function readWorkingGraph(diagramId: string) {
  const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
  const graph = await prisma.diagram.findUnique({ where: { id: diagramId, deletedAt: null }, select: { nodes: true, edges: true } });
  return graph && { nodes: pending?.nodes ?? graph.nodes, edges: pending?.edges ?? graph.edges };
}

type SaveInput = { diagramId: string; versionId: string; scopeType: string; scopeId: string; category: string;
  revision: string | null; basis: string; draft: unknown };

export async function saveIecSecurityLevel(input: SaveInput) {
  if (!input || ![input.diagramId, input.versionId, input.scopeId].every(validConduitId) ||
    (input.revision !== null && !validConduitId(input.revision)) || typeof input.basis !== 'string' || input.basis.length !== 64) return 'invalid';
  const { diagramId, versionId, scopeId } = input;
  const scopeType = iecScopeType(input.scopeType);
  const category = iecCategory(input.category);
  const draft = readIecLevelDraft(input.draft);
  if (!scopeType || !category || !draft) return 'invalid';
  const { user } = await requireSession();
  const diagram = await prisma.diagram.findUnique({
    where: { id: diagramId, deletedAt: null, project: { iec62443: true } }, select: { projectId: true },
  });
  if (!diagram || !await canWriteProject(diagram.projectId, user.id)) return 'unavailable';
  const { projectId } = diagram;
  return withProjectReleaseLock(projectId, async (tx) => {
    const actor = await tx.user.findFirst({ where: { ...assignableProjectMember(projectId), id: user.id }, select: { name: true } });
    const version = await tx.projectVersion.findUnique({ where: { id: versionId, projectId, status: 'active', project: { iec62443: true } }, select: { id: true } });
    if (!actor || !version) return 'unavailable';
    const [graph] = await tx.$queryRaw<{ nodes: unknown; edges: unknown }[]>`SELECT nodes, edges FROM diagrams WHERE id = ${diagramId} AND "projectId" = ${projectId} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!graph) return 'unavailable';
    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    const runs = await readCiTestRuns(projectId, versionId, tx);
    const scope = assessableScopes({ nodes: pending?.nodes ?? graph.nodes, edges: pending?.edges ?? graph.edges }, runs)
      .find((scope) => scope.scopeType === scopeType && scope.scopeId === scopeId);
    const row = scope?.rows.find((item) => item.category === category);
    if (!row || row.basis !== input.basis) return 'changed';
    const key = { versionId, diagramId, scopeType, scopeId, category };
    const where = { versionId_diagramId_scopeType_scopeId_category: key, projectId };
    const stored = await tx.iecLevelAssessment.findUnique({ where, select: { revision: true } });
    if ((stored?.revision ?? null) !== input.revision) return 'conflict';
    const data = { ...draft, basis: row.basis, revision: crypto.randomUUID(), assessorId: user.id, assessorName: actor.name, assessedAt: new Date() };
    if (stored) await tx.iecLevelAssessment.update({ where, data });
    else await tx.iecLevelAssessment.create({ data: { ...key, ...data, projectId } });
    return 'saved';
  });
}
