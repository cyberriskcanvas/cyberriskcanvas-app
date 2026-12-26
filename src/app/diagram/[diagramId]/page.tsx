import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { canWriteProject } from '@/lib/access';
import { redirect } from 'next/navigation';
import { getDiagram } from '@/actions/diagrams';
import { getActiveVersion } from '@/actions/baselines';
import { getProjectNotes, getIec62443, getOperatingProfile } from '@/actions/projects';
import DiagramEditorClient from '@/components/DiagramEditor/DiagramEditorClient';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { readMeasureTarget } from '@/utils/measurePlanning';
import { readRiskAssessmentTarget } from '@/utils/riskAssessment';
import type { DiagramEdge, DiagramNode } from '@/types';

interface Props {
  params: Promise<{ diagramId: string }>;
  searchParams: Promise<Partial<Record<'component' | 'connection' | 'tab' | 'view' | 'measure' | 'risk' | 'version', string | string[]>>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { diagramId } = await params;
  try {
    const diagram = await getDiagram(diagramId);
    return { title: diagram.project.name || diagram.name };
  } catch {
    return { title: 'Diagram' };
  }
}

export default async function DiagramEditorPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session) redirect('/login');

  const { diagramId } = await params;
  const diagram = await getDiagram(diagramId);
  const search = await searchParams;
  const nodes = diagram.nodes as DiagramNode[];
  const edges = Array.isArray(diagram.edges) ? diagram.edges as unknown as DiagramEdge[] : [];
  const initialProjectTab = search.tab === 'assessment' || search.tab === 'operations' ? search.tab : null;
  const initialComponentId = initialProjectTab !== 'assessment' && typeof search.component === 'string' &&
    nodes.some((node) => node.id === search.component && node.type !== 'note') ? search.component : null;
  const initialConnectionId = !initialProjectTab && !initialComponentId && typeof search.connection === 'string' &&
    edges.some((edge) => edge?.id === search.connection) ? search.connection : null;
  const initialMeasureId = search.view === 'measures'
    ? readMeasureTarget(diagramId, initialComponentId, search.measure)?.measureId ?? null : null;
  const [activeVersion, projectNotes, iec62443, operatingProfile, canEdit] = await Promise.all([
    getActiveVersion(diagram.projectId),
    getProjectNotes(diagram.projectId),
    getIec62443(diagram.projectId),
    getOperatingProfile(diagram.projectId),
    canWriteProject(diagram.projectId, session.user.id),
  ]);

  return (
    <DiagramEditorClient
      iec62443={iec62443}
      operatingProfile={operatingProfile}
      canEdit={canEdit}
      initialRequirements={readSecurityRequirements(activeVersion?.securityRequirements)}
      initialComponentId={initialComponentId}
      initialConnectionId={initialConnectionId}
      initialComponentTab={search.view === 'measures' || search.view === 'iec62443' ? search.view : 'overview'}
      initialMeasureId={initialMeasureId}
      initialProjectTab={initialProjectTab}
      initialAssessmentView={initialProjectTab === 'assessment' && search.view === 'requirements' ? 'requirements' : 'risks'}
      riskAssessmentTarget={initialProjectTab === 'assessment'
        ? readRiskAssessmentTarget(search.component, search.risk, search.version) : null}
      diagram={{
        id: diagram.id,
        name: diagram.project.name || diagram.name,
        diagramName: diagram.name,
        projectId: diagram.projectId,
        nodes,
        edges,
        viewport: diagram.viewport as { x: number; y: number; zoom: number },
        initialNotes: projectNotes.notes,
        notesUpdatedByName: projectNotes.notesUpdatedByName,
        notesUpdatedAt: projectNotes.notesUpdatedAt,
      }}
      user={{
        id: session.user.id,
        name: session.user.name ?? '',
        color: session.user.color,
        companyLogo: session.user.companyLogo ?? undefined,
        companyName: session.user.companyName ?? undefined,
      }}
      activeVersion={activeVersion ? {
        id: activeVersion.id,
        number: activeVersion.number,
        status: activeVersion.status as 'active' | 'frozen',
        label: activeVersion.label,
        frozenAt: activeVersion.frozenAt?.toISOString() ?? null,
        frozenByName: activeVersion.frozenByName ?? null,
      } : null}
    />
  );
}
