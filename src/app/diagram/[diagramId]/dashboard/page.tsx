import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { prisma } from '@/lib/db';
import type { DiagramNode } from '@/types';
import { redirect } from 'next/navigation';
import { getDiagram } from '@/actions/diagrams';
import { getActiveVersion } from '@/actions/baselines';
import { getIec62443 } from '@/actions/projects';
import { getJourneyData, getDocContext } from '@/actions/productInfo';
import { annexViiCoverage, generateAnnexII, generateDeclaration } from '@/utils/docGenerators';
import { getModelCheckDismissed } from '@/actions/modelCheck';
import DashboardClient from '@/components/Dashboard/DashboardClient';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { measureEvidenceFiles } from '@/utils/measureEvidence';
import { readRequirementEvidenceRecords } from '@/lib/requirementEvidence';
import { readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { collectRequirementTests, requirementTestKey } from '@/utils/requirementVerification';

interface Props {
  params: Promise<{ diagramId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { diagramId } = await params;
  try {
    const diagram = await getDiagram(diagramId);
    return { title: `${diagram.project.name || diagram.name} · Reports & exports` };
  } catch {
    return { title: 'Reports & exports' };
  }
}

export default async function DashboardPage({ params }: Props) {
  const session = await auth();
  if (!session) redirect('/login');

  const { diagramId } = await params;
  const diagram = await getDiagram(diagramId);
  const [activeVersion, iec62443, journey, modelDismissed, docs] = await Promise.all([getActiveVersion(diagram.projectId), getIec62443(diagram.projectId), getJourneyData(diagram.projectId), getModelCheckDismissed(diagram.projectId), getDocContext(diagram.projectId)]);
  const nodes = diagram.nodes as DiagramNode[];
  const requirements = readSecurityRequirements(activeVersion?.securityRequirements);
  const requirementTestKeys = new Set(requirements.flatMap(({ testLinks }) => (testLinks ?? []).map(requirementTestKey)));
  const requirementEvidenceIds = [...new Set(requirements.flatMap(({ evidenceIds }) => evidenceIds ?? []))];
  const hasCiTests = nodes.some((node) => node.data.securityTests?.some((test) => test.ciSource));
  const evidenceIds = [...new Set(nodes.flatMap((node) =>
    (node.data.measures ?? []).flatMap((measure) => (measure.evidenceFiles ?? []).map(({ id }) => id)),
  ))];
  const [ciLatest, evidence, requirementDiagrams, requirementEvidence] = await Promise.all([
    activeVersion && (hasCiTests || requirementTestKeys.size > 0) ? readCiTestRuns(diagram.projectId, activeVersion.id) : [],
    evidenceIds.length ? prisma.measureEvidence.findMany({
      where: { id: { in: evidenceIds }, projectId: diagram.projectId, diagramId, removedAt: null },
      select: { id: true, name: true, size: true, diagramId: true, measureId: true, removedAt: true },
    }) : [],
    requirementTestKeys.size > 0 ? readMeasureDiagrams([diagram.projectId]) : [],
    readRequirementEvidenceRecords(diagram.projectId, requirementEvidenceIds),
  ]);
  const requirementTests = collectRequirementTests(requirementDiagrams, ciLatest)
    .filter((test) => requirementTestKeys.has(requirementTestKey(test)));
  const evidenceById = new Map(evidence.map((file) => [file.id, file]));
  const reportNodes = evidenceIds.length ? nodes.map((node): DiagramNode => {
    if (!node.data.measures?.some((measure) => measure.evidenceFiles?.length)) return node;
    const measures = node.data.measures.map((measure) => ({
      ...measure,
      evidenceFiles: measureEvidenceFiles(measure, diagramId, evidenceById, false)
        .flatMap(({ id, name, available }) => available ? [{ id, name }] : []),
    }));
    return { ...node, data: { ...node.data, measures } };
  }) : nodes;
  const annexVii = annexViiCoverage(docs.data, docs.facts, generateAnnexII(docs.data, docs.facts, 'en').missing.length === 0, generateDeclaration(docs.data, docs.facts, 'en').missing.length === 0);

  return (
    <DashboardClient
      diagramId={diagramId}
      projectId={diagram.projectId}
      diagramName={diagram.project.name || diagram.name}
      versionId={activeVersion?.id ?? null}
      initialNodes={reportNodes}
      ciLatest={ciLatest}
      requirements={requirements}
      requirementVerification={{
        tests: requirementTests,
        evidence: requirementEvidence.map(({ id, name, diagramName, removed }) => ({ id, name, diagramName, available: !removed })),
      }}
      iec62443={iec62443}
      craChecklist={journey.checklist}
      operatingProfile={journey.operatingProfile ?? null}
      initialEdges={diagram.edges as unknown[]}
      modelDismissed={modelDismissed}
      annexVii={annexVii}
      lockState={{
        isLocked: activeVersion?.status === 'frozen',
        lockedLabel: activeVersion?.label ?? null,
        lockedByName: activeVersion?.frozenByName ?? null,
        lockedAt: activeVersion?.frozenAt?.toISOString() ?? null,
        parentId: null,
      }}
    />
  );
}
