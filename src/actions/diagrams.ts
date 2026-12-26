'use server';

import { requireSession } from '@/lib/auth';
import { bufferDiagram, discardDiagramBuffer, readBufferedDiagramPatches, retainBufferedRiskHistory, withDiagramWriteLock } from '@/lib/redis';
import { assertDiagramAccess, assertDiagramWriteAccess, assertProjectWriteAccess } from '@/lib/access';
import { prisma } from '@/lib/db';
import type { DiagramEdge, DiagramNode } from '@/types';
import { preserveIecConduits } from '@/utils/iecConduits';
import { preserveTraceabilityState } from '@/utils/measureVerification';
import { preserveRiskEdits } from '@/utils/riskAssessment';
import { preserveThreatReviews } from '@/utils/threatSuggestionReview';
import { preserveCanvasLibraryUpdates } from '@/utils/componentLibraryUpdates';

export async function getDiagram(id: string) {
  const session = await requireSession();
  // Access is verified before diagram data is fetched - avoids reading
  // sensitive node/edge data prior to the authorization check.
  await assertDiagramAccess(id, session.user.id);
  const pending = (await readBufferedDiagramPatches([id], { strict: false })).get(id);
  const diagram = await prisma.diagram.findUnique({
    where: { id, deletedAt: null },
    include: { project: { select: { name: true, teamId: true } } },
  });
  if (!diagram) throw new Error('Diagram not found');
  return { ...diagram, ...pending };
}

export async function saveDiagram(
  id: string,
  data: { nodes?: unknown; edges?: unknown; viewport?: unknown; name?: string },
  { canvasAutosave = false } = {},
) {
  const session = await requireSession();
  await assertDiagramWriteAccess(id, session.user.id);

  const diagram = await prisma.diagram.findUnique({ where: { id, deletedAt: null }, select: { projectId: true } });
  if (diagram) {
    const activeVersion = await prisma.projectVersion.findFirst({
      where: { projectId: diagram.projectId, status: 'active' },
      orderBy: { number: 'desc' },
      select: { status: true, label: true, number: true },
    });
    if (activeVersion?.status === 'frozen') {
      throw new Error(`Version ${activeVersion.number}${activeVersion.label ? ` (${activeVersion.label})` : ''} is frozen. Create a new version to make changes.`);
    }
  }

  const patch: Record<string, unknown> = {};
  if (data.nodes !== undefined) patch.nodes = data.nodes;
  if (data.edges !== undefined) patch.edges = data.edges;
  if (data.viewport !== undefined) patch.viewport = data.viewport;
  if (data.name !== undefined) patch.name = data.name;

  if (canvasAutosave && (Array.isArray(data.nodes) || Array.isArray(data.edges))) {
    await withDiagramWriteLock(id, async (tx) => {
      const pending = (await readBufferedDiagramPatches([id])).get(id);
      const saved = await tx.diagram.findUniqueOrThrow({ where: { id }, select: { nodes: true, edges: true } });
      const current = pending?.nodes ?? saved.nodes;
      if (Array.isArray(data.nodes) && Array.isArray(current)) {
        const savedNodes = current as unknown as DiagramNode[];
        const reviewed = preserveThreatReviews(preserveCanvasLibraryUpdates(data.nodes as DiagramNode[], savedNodes), savedNodes);
        patch.nodes = preserveTraceabilityState(preserveRiskEdits(reviewed, savedNodes), savedNodes);
      }
      const currentEdges = pending?.edges ?? saved.edges;
      if (Array.isArray(data.edges) && Array.isArray(currentEdges)) {
        patch.edges = preserveIecConduits(data.edges as DiagramEdge[], currentEdges as DiagramEdge[], true);
      }
      await bufferDiagram(id, patch, session.user.id, tx, { strict: true });
    });
  } else {
    await bufferDiagram(id, patch, session.user.id, undefined, { strict: Array.isArray(data.nodes) });
  }
  return { id };
}

export async function createDiagram(projectId: string, name: string) {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);
  return prisma.diagram.create({ data: { projectId, name: name.trim() } });
}

export async function deleteDiagram(id: string) {
  const session = await requireSession();
  await assertDiagramWriteAccess(id, session.user.id);
  // Soft delete keeps the diagram's freeze snapshots (audit records). Pending edits are dropped, not flushed.
  await withDiagramWriteLock(id, async (tx) => {
    await retainBufferedRiskHistory(id, tx);
    await tx.diagram.update({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
  });
  await discardDiagramBuffer(id);
}
