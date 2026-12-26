'use server';

import { assertDiagramWriteAccess, findProjectAssignee } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { emitDiagramEvent } from '@/lib/diagramEvents';
import { bufferDiagram } from '@/lib/redis';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import { readLockedWorkingDiagram } from '@/lib/workingDiagramEdit';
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
  const projectId = await assertDiagramWriteAccess(diagramId, user.id);

  const result = await withProjectReleaseLock(projectId, async (tx) => {
    const actor = await findProjectAssignee(projectId, user.id, tx);
    if (!actor) return { status: 'unavailable' } as const;
    const active = await tx.projectVersion.findUnique({
      where: { id: versionId, projectId, status: 'active', project: { iec62443: true } }, select: { id: true },
    });
    if (!active) return { status: 'unavailable' } as const;
    const stored = await readLockedWorkingDiagram(tx, { projectId, diagramId });
    if (!stored || !Array.isArray(stored.nodes) || !Array.isArray(stored.edges)) return { status: 'unavailable' } as const;
    const { nodes, edges } = stored;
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
  if (result.status === 'saved') emitDiagramEvent(diagramId, 'iec-conduit-saved', { edgeId, assessment: result.assessment });
  return result;
}
