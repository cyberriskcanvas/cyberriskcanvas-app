'use server';

import { getActiveVersion } from '@/actions/baselines';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { prisma } from '@/lib/db';
import { readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { withAvailableMeasureEvidence } from '@/lib/reportMeasureEvidence';
import type { DiagramNode } from '@/types';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { collectProductTraceabilityReport } from '@/utils/traceabilityGaps';
import { isRecordId } from '@/utils/validation';

export async function getProductTraceabilityReport(projectId: string) {
  if (!isRecordId(projectId)) throw new Error('Invalid product');
  // This read also checks that the current session can access the product.
  const activeVersion = await getActiveVersion(projectId);
  const raw = await readMeasureDiagrams([projectId]);
  const diagrams = raw.map(({ id, name, nodes }) => ({ id, name, nodes: nodes as DiagramNode[] }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const hasCiTests = diagrams.some(({ nodes }) => nodes.some(({ data }) => data.securityTests?.some((test) => test.ciSource)));
  const [reportDiagrams, ciLatest] = await Promise.all([
    withAvailableMeasureEvidence(projectId, diagrams),
    activeVersion && hasCiTests ? readCiTestRuns(projectId, activeVersion.id) : [],
  ]);
  const current = await prisma.projectVersion.findFirst({
    where: { projectId, status: 'active' }, orderBy: { number: 'desc' }, select: { id: true },
  });
  if (current?.id !== activeVersion?.id) return { status: 'changed' } as const;

  return {
    status: 'ok', versionId: activeVersion?.id ?? null, diagramCount: diagrams.length,
    ...collectProductTraceabilityReport(reportDiagrams, readSecurityRequirements(activeVersion?.securityRequirements), ciLatest),
  } as const;
}
