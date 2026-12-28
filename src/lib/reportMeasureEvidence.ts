import { prisma } from '@/lib/db';
import type { DiagramNode } from '@/types';
import { measureEvidenceFiles } from '@/utils/measureEvidence';

export async function withAvailableMeasureEvidence<T extends { id: string; nodes: DiagramNode[] }>(
  projectId: string, diagrams: T[],
): Promise<T[]> {
  const evidenceIds = [...new Set(diagrams.flatMap(({ nodes }) => nodes.flatMap(({ data }) =>
    (data.measures ?? []).flatMap((measure) => (measure.evidenceFiles ?? []).map(({ id }) => id)),
  )))];
  if (!evidenceIds.length) return diagrams;
  const files = await prisma.measureEvidence.findMany({
    where: { id: { in: evidenceIds }, projectId, diagram: { projectId, deletedAt: null }, removedAt: null },
    select: { id: true, name: true, size: true, diagramId: true, measureId: true, removedAt: true },
  });
  const evidenceById = new Map(files.map((file) => [file.id, file]));

  return diagrams.map((diagram) => ({
    ...diagram,
    nodes: diagram.nodes.map((node) => {
      if (!node.data.measures?.some((measure) => measure.evidenceFiles?.length)) return node;
      const measures = node.data.measures.map((measure) => ({
        ...measure,
        evidenceFiles: measureEvidenceFiles(measure, diagram.id, evidenceById, false)
          .flatMap(({ id, name, available }) => available ? [{ id, name }] : []),
      }));
      return { ...node, data: { ...node.data, measures } };
    }),
  }));
}
