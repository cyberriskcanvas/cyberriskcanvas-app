'use server';

import type { Server } from 'socket.io';
import { assertProjectAccess, canWriteProject } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { audit } from '@/lib/audit';
import { requireSession } from '@/lib/auth';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { prisma } from '@/lib/db';
import { readReleaseDiagrams } from '@/lib/releaseDiagrams';
import type { DiagramNode } from '@/types';
import { applyMeasurePlanning, measurePlanningRevision, parseMeasurePlanning, readMeasurePlanning, type MeasurePlanningState, type MeasureWorkItem } from '@/utils/measurePlanning';
import { getMeasureVerification } from '@/utils/measureVerification';
import type { Prisma } from '@/generated/prisma/client';

function assignableMember(projectId: string): Prisma.UserWhereInput {
  return {
    OR: [
      { projects: { some: { id: projectId, teamId: null } } },
      { memberships: { some: { team: { type: { not: 'review' }, projects: { some: { id: projectId } } } } } },
    ],
  };
}

export async function getProductMeasureWorklist(projectId: string) {
  if (typeof projectId !== 'string' || !projectId || projectId.length > 200) return null;
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const [version, canEdit] = await Promise.all([
    prisma.projectVersion.findFirst({
      where: { projectId, status: 'active' }, orderBy: { number: 'desc' },
      select: { id: true, number: true },
    }),
    canWriteProject(projectId, session.user.id),
  ]);
  if (!version) return null;
  const [diagrams, assignees] = await Promise.all([
    readReleaseDiagrams(projectId),
    canEdit ? prisma.user.findMany({ where: assignableMember(projectId), select: { id: true, name: true, email: true }, orderBy: [{ name: 'asc' }, { email: 'asc' }] }) : [],
  ]);
  const views = diagrams.map((diagram) => ({ ...diagram, nodes: Array.isArray(diagram.nodes) ? diagram.nodes as DiagramNode[] : [] }));
  const usesCi = views.some((diagram) => diagram.nodes.some((node) => node.data?.securityTests?.some((test) => test.ciSource)));
  const ci = usesCi ? await readCiTestRuns(projectId, version.id) : [];
  if (!await prisma.projectVersion.findFirst({ where: { id: version.id, status: 'active' }, select: { id: true } })) return null;
  const items = views.flatMap((diagram) => diagram.nodes.flatMap((node): MeasureWorkItem[] => {
    if (!node.data || node.type === 'boundary' || node.type === 'note') return [];
    return (node.data.measures ?? []).map((measure) => {
      const plan = readMeasurePlanning(measure);
      return {
        diagramId: diagram.id, diagramName: diagram.name, componentId: node.id, componentLabel: node.data.label || node.id,
        measureId: measure.id, title: measure.title, plan,
        verification: getMeasureVerification(measure, node.data.securityTests ?? [], ci).status,
        verificationWhenMitigated: getMeasureVerification({ ...measure, status: 'mitigated' }, node.data.securityTests ?? [], ci).status,
      };
    });
  }));
  return { version, canEdit, assignees, items, userId: session.user.id };
}

type Result = { status: 'saved' | 'conflict'; plan: MeasurePlanningState } |
  { status: 'invalid' | 'missing' | 'version-changed' | 'invalid-assignee' };
type Saved = { status: 'saved'; plan: MeasurePlanningState; projectId: string; actorId: string };
type InternalResult = Exclude<Result, { status: 'saved' | 'conflict' }> | { status: 'conflict'; plan: MeasurePlanningState } | Saved;

export async function saveMeasurePlanning(input: ComponentEditTarget & {
  measureId: string; expected: string; planning: unknown;
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.measureId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  ) || typeof input.expected !== 'string') return { status: 'invalid' };
  const draft = parseMeasurePlanning(input.planning);
  if (!draft) return { status: 'invalid' };

  const result = await editActiveComponent<InternalResult>(input, async (data, user, _requirements, { tx, projectId }) => {
    const measures = data.measures ?? [];
    const current = measures.find((measure) => measure.id === input.measureId);
    if (!current) return { result: { status: 'missing' } };
    const plan = readMeasurePlanning(current);
    if (measurePlanningRevision(plan) !== input.expected) return { result: { status: 'conflict', plan } };
    if (draft.status !== plan.status && (plan.riskAccepted || draft.status === 'risk-accepted')) {
      return { result: { status: 'invalid' } };
    }
    let owner = draft.owner;
    if (draft.ownerUserId) {
      const assignee = await tx.user.findFirst({
        where: { ...assignableMember(projectId), id: draft.ownerUserId }, select: { name: true },
      });
      if (!assignee && draft.ownerUserId !== plan.ownerUserId) return { result: { status: 'invalid-assignee' } };
      owner = assignee?.name ?? plan.owner;
    }
    const measure = applyMeasurePlanning(current, { ...draft, owner });
    return {
      result: { status: 'saved', plan: readMeasurePlanning(measure), projectId, actorId: user.id },
      patch: { measures: measures.map((entry) => entry === current ? measure : entry) },
    };
  });
  if (result.status !== 'saved') return result;
  audit({
    action: 'measure.plan', actorId: result.actorId, targetType: 'measure', targetId: input.measureId,
    details: {
      projectId: result.projectId, diagramId: input.diagramId, componentId: input.componentId, versionId: input.versionId,
      ownerUserId: result.plan.ownerUserId, dueDate: result.plan.dueDate, status: result.plan.status,
    },
  });
  (globalThis as { io?: Server }).io?.to(input.diagramId).emit('measure-plan-saved', {
    componentId: input.componentId, measureId: input.measureId, plan: result.plan,
  });
  return { status: 'saved', plan: result.plan };
}
