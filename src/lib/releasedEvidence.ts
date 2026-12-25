import { Prisma } from '@/generated/prisma/client';
import type { DiagramNode } from '@/types';
import type { ReleaseDiagrams } from './releaseDiagrams';

type EvidenceScope = { id: string; projectId: string; diagramId: string; measureId: string };

export async function hasReleasedEvidence(
  database: Pick<Prisma.TransactionClient, '$queryRaw'>,
  { id, projectId, diagramId, measureId }: EvidenceScope,
  versionId?: string,
) {
  const [result] = await database.$queryRaw<{ found: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM project_versions v
      WHERE v."projectId" = ${projectId} AND v.status = 'frozen'
        ${versionId === undefined ? Prisma.empty : Prisma.sql`AND v.id = ${versionId}`}
        AND (
          v."securityRequirements" @> jsonb_build_array(jsonb_build_object('evidenceIds', jsonb_build_array(${id}::text)))
          OR EXISTS (
            SELECT 1 FROM diagram_versions d
            WHERE d."projectVersionId" = v.id AND d."diagramId" = ${diagramId}
              AND jsonb_path_exists(d.nodes,
                '$[*].data.measures[*] ? (@.id == $measure).evidenceFiles[*] ? (@.id == $file)',
                jsonb_build_object('measure', ${measureId}::text, 'file', ${id}::text))
          )
        )
    ) AS found`;
  return result.found;
}

export async function readReleaseEvidence(
  tx: Prisma.TransactionClient, projectId: string, diagrams: ReleaseDiagrams, fileIds: string[],
): Promise<ReleaseDiagrams> {
  if (!fileIds.length) return diagrams;
  const records = await tx.measureEvidence.findMany({
    where: { projectId, id: { in: fileIds }, removedAt: null },
    select: { id: true, name: true, diagramId: true, measureId: true },
  });
  const byId = new Map(records.map((record) => [record.id, record]));
  return diagrams.map((diagram) => {
    if (!Array.isArray(diagram.nodes)) return diagram;
    const nodes = (diagram.nodes as DiagramNode[]).map((node) => {
      if (!node.data?.measures?.some((measure) => measure.evidenceFiles?.length)) return node;
      const measures = node.data.measures.map((measure) => {
        if (!measure.evidenceFiles?.length) return measure;
        const evidenceFiles = [...new Set(measure.evidenceFiles.map(({ id }) => id))].flatMap((id) => {
          const record = byId.get(id);
          return record?.diagramId === diagram.id && record.measureId === measure.id ? [{ id, name: record.name }] : [];
        });
        return { ...measure, evidenceFiles };
      });
      return { ...node, data: { ...node.data, measures } };
    });
    return { ...diagram, nodes };
  });
}
