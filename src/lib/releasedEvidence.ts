import { Prisma } from '@/generated/prisma/client';
import type { DiagramNode } from '@/types';
import { measureEvidenceFiles } from '@/utils/measureEvidence';
import { collectRiskDecisionEvidence, readRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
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
          OR v."complianceSnapshot" @> jsonb_build_object('riskDecisionEvidenceIds', jsonb_build_array(${id}::text))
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
  tx: Prisma.TransactionClient, projectId: string, diagrams: ReleaseDiagrams, measureFileIds: string[],
) {
  const decisionIds = new Set(collectRiskDecisionEvidence(diagrams).flatMap(({ evidence }) => [...evidence.residual, ...evidence.acceptance]));
  const fileIds = [...new Set([...measureFileIds, ...decisionIds])];
  if (!fileIds.length) return { snapshots: diagrams, riskDecisionEvidenceIds: [] };
  const records = await tx.measureEvidence.findMany({
    where: { projectId, diagram: { projectId }, id: { in: fileIds }, removedAt: null },
    select: { id: true, name: true, size: true, diagramId: true, measureId: true, removedAt: true },
  });
  const byId = new Map(records.map((record) => [record.id, record]));
  const snapshots = diagrams.map((diagram) => {
    if (!Array.isArray(diagram.nodes)) return diagram;
    const nodes = (diagram.nodes as DiagramNode[]).map((node) => {
      const { data } = node;
      const hasMeasureFiles = data?.measures?.some((measure) => measure.evidenceFiles?.length);
      const hasDecisions = (node.type === 'hardware' || node.type === 'software') && data?.risks?.some((risk) => risk.decisionEvidence);
      if (!hasMeasureFiles && !hasDecisions) return node;
      const measures = hasMeasureFiles ? data.measures?.map((measure) => {
        if (!measure.evidenceFiles?.length) return measure;
        const evidenceFiles = measureEvidenceFiles(measure, diagram.id, byId, false)
          .filter(({ available }) => available)
          .map(({ id, name }) => ({ id, name }));
        return { ...measure, evidenceFiles };
      }) : data.measures;
      const risks = hasDecisions ? data.risks?.map((risk) => {
        if (!risk.decisionEvidence) return risk;
        const { residual, acceptance } = readRiskDecisionEvidence(risk);
        return {
          ...risk,
          decisionEvidence: {
            ...risk.decisionEvidence,
            residual: residual.filter((id) => byId.has(id)),
            acceptance: acceptance.filter((id) => byId.has(id)),
          },
        };
      }) : data.risks;
      return { ...node, data: { ...data, measures, risks } };
    });
    return { ...diagram, nodes };
  });
  return { snapshots, riskDecisionEvidenceIds: [...decisionIds].filter((id) => byId.has(id)).sort() };
}
