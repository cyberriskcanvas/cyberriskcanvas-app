import { prisma } from './db';

export async function readRequirementEvidenceRecords(projectId: string, ids?: string[], activeOnly = false) {
  if (ids?.length === 0) return [];
  const records = await prisma.measureEvidence.findMany({
    where: {
      projectId, diagram: { projectId },
      ...(ids && { id: { in: ids } }), ...(activeOnly && { removedAt: null }),
    },
    select: { id: true, name: true, diagramId: true, removedAt: true, diagram: { select: { name: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  return records.map(({ id, name, diagramId, removedAt, diagram }) => ({
    id, name, diagramId, diagramName: diagram.name, removed: removedAt !== null,
  }));
}
