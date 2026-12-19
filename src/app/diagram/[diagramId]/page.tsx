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
import type { DiagramNode } from '@/types';

interface Props {
  params: Promise<{ diagramId: string }>;
  searchParams: Promise<{ component?: string | string[]; tab?: string | string[]; view?: string | string[]; measure?: string | string[] }>;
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
  const initialComponentId = typeof search.component === 'string' &&
    nodes.some((node) => node.id === search.component && node.type !== 'note') ? search.component : null;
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
      initialComponentTab={search.view === 'measures' ? 'measures' : 'overview'}
      initialMeasureId={initialMeasureId}
      initialOperations={search.tab === 'operations'}
      diagram={{
        id: diagram.id,
        name: diagram.project.name || diagram.name,
        projectId: diagram.projectId,
        nodes,
        edges: diagram.edges as unknown[],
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
