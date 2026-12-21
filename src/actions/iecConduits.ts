'use server';

import type { Server } from 'socket.io';
import { assertDiagramWriteAccess, assignableProjectMember } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { bufferDiagram, readBufferedDiagramPatches } from '@/lib/redis';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { DiagramEdge, DiagramNode, IecConduitAssessment } from '@/types';
import { conduitContexts, conduitTestKey, readIecConduitDraft, validConduitId } from '@/utils/iecConduits';

type Input = { diagramId: string; versionId: string; edgeId: string; expectedRevision: number; expectedBasis: string; draft: unknown };

export async function saveIecConduit(input: Input) {
  if (!input || ![input.diagramId, input.versionId, input.edgeId].every(validConduitId) ||
    !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || typeof input.expectedBasis !== 'string') {
    return { status: 'invalid' } as const;
  }
  const draft = readIecConduitDraft(input.draft);
  if (!draft) return { status: 'invalid' } as const;
  const { user } = await requireSession();
  const { diagramId, versionId, edgeId } = input;
  await assertDiagramWriteAccess(diagramId, user.id);
  const diagram = await prisma.diagram.findUnique({ where: { id: diagramId, deletedAt: null }, select: { projectId: true } });
  if (!diagram) return { status: 'unavailable' } as const;
  const { projectId } = diagram;

  const result = await withProjectReleaseLock(projectId, async (tx) => {
    const actor = await tx.user.findFirst({ where: { ...assignableProjectMember(projectId), id: user.id }, select: { id: true } });
    if (!actor) return { status: 'unavailable' } as const;
    const active = await tx.projectVersion.findUnique({
      where: { id: versionId, projectId, status: 'active', project: { iec62443: true } }, select: { id: true },
    });
    if (!active) return { status: 'unavailable' } as const;
    // Coordinate scoped saves with canvas writes, diagram deletion and release freeze.
    const [stored] = await tx.$queryRaw<{ nodes: unknown; edges: unknown }[]>`SELECT nodes, edges FROM diagrams WHERE id = ${diagramId} AND "projectId" = ${projectId} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!stored) return { status: 'unavailable' } as const;
    const pending = (await readBufferedDiagramPatches([diagramId])).get(diagramId);
    const nodes = pending?.nodes ?? stored.nodes;
    const edges = pending?.edges ?? stored.edges;
    if (!Array.isArray(nodes) || !Array.isArray(edges)) return { status: 'unavailable' } as const;
    const edge = (edges as DiagramEdge[]).find((candidate) => candidate?.id === edgeId);
    const [context] = edge ? conduitContexts(nodes as DiagramNode[], [edge]) : [];
    if (!context) return { status: 'unavailable' } as const;
    const revision = context.assessment?.revision ?? 0;
    if (revision !== input.expectedRevision) return { status: 'conflict', assessment: context.assessment } as const;
    if (context.basis !== input.expectedBasis) return { status: 'connection-changed' } as const;
    const tests = new Set(context.tests.map(({ key }) => key));
    if (draft.controls.some((control) => control.kind === 'test' && !tests.has(conduitTestKey(control.componentId, control.testId)))) {
      return { status: 'test-missing' } as const;
    }
    const assessment: IecConduitAssessment = { ...draft, revision: revision + 1, basis: context.basis };
    await bufferDiagram(diagramId, { edges: (edges as DiagramEdge[]).map((current) => current === edge
      ? { ...current, data: { ...current.data, iecConduit: assessment } } : current) }, user.id, tx, { strict: true });
    return { status: 'saved', assessment } as const;
  });
  if (result.status === 'saved') (globalThis as { io?: Server }).io?.to(diagramId).emit('iec-conduit-saved', { edgeId, assessment: result.assessment });
  return result;
}
