'use server';

import type { Server } from 'socket.io';
import { assertProjectAccess, canWriteProject } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { audit } from '@/lib/audit';
import { requireSession } from '@/lib/auth';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { prisma } from '@/lib/db';
import { readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { collectMeasureEntries, hasLinkedCiTests, measureWorkItems } from '@/utils/measureWorklist';
import { applyMeasurePlanning, isMyPendingMeasure, measurePlanningRevision, parseMeasurePlanning, readMeasurePlanning, type MeasurePlanningState, type PersonalMeasure } from '@/utils/measurePlanning';
import type { Prisma } from '@/generated/prisma/client';
import { visibleProjectIds } from './projects';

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
    readMeasureDiagrams([projectId]),
    canEdit ? prisma.user.findMany({ where: assignableMember(projectId), select: { id: true, name: true, email: true }, orderBy: [{ name: 'asc' }, { email: 'asc' }] }) : [],
  ]);
  const entries = collectMeasureEntries(diagrams);
  const ci = hasLinkedCiTests(entries) ? await readCiTestRuns(projectId, version.id) : [];
  if (!await prisma.projectVersion.findFirst({ where: { id: version.id, status: 'active' }, select: { id: true } })) return null;
  return { version, canEdit, assignees, items: measureWorkItems(entries, ci), userId: session.user.id };
}

export async function getMyMeasureWorklist(): Promise<PersonalMeasure[]> {
  const { user } = await requireSession();
  const visible = await visibleProjectIds(user.id);
  const projects = await prisma.project.findMany({
    where: {
      ...(visible !== null && { id: { in: visible } }),
      versions: { some: { status: 'active' } },
    },
    select: {
      id: true, name: true,
      versions: { where: { status: 'active' }, orderBy: { number: 'desc' }, take: 1, select: { id: true, number: true } },
    },
  });
  const diagrams = await readMeasureDiagrams(projects.map(({ id }) => id));
  const diagramsByProject = Map.groupBy(diagrams, (diagram) => diagram.projectId);
  const assignments = await Promise.all(projects.map(async ({ id, name, versions }) => {
    const version = versions[0];
    if (!version) return { items: [], versionId: '' };
    const entries = collectMeasureEntries(diagramsByProject.get(id) ?? [], user.id);
    const awaitingVerification = entries.filter(({ measure }) => measure.status === 'mitigated' && !measure.riskAccepted);
    const ci = hasLinkedCiTests(awaitingVerification) ? await readCiTestRuns(id, version.id) : [];
    const items = measureWorkItems(entries, ci).filter((item) => isMyPendingMeasure(item, user.id))
      .map(({ plan, verification, verificationWhenMitigated: _verificationWhenMitigated, ...item }): PersonalMeasure => ({
        ...item, projectName: name, versionNumber: version.number,
        owner: plan.owner, dueDate: plan.dueDate, status: plan.status, verification,
      }));
    return { items, versionId: version.id };
  }));
  const candidateVersions = assignments.filter(({ items }) => items.length).map(({ versionId }) => versionId);
  if (!candidateVersions.length) return [];
  const active = await prisma.projectVersion.findMany({
    where: { id: { in: candidateVersions }, status: 'active' }, select: { id: true },
  });
  const activeIds = new Set(active.map(({ id }) => id));
  return assignments.flatMap(({ items, versionId }) => activeIds.has(versionId) ? items : []);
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
