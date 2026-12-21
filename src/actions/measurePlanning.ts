'use server';

import type { Server } from 'socket.io';
import { assertProjectAccess, assignableProjectMember, canWriteProject } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { readFrozenCiTestRuns } from '@/lib/ciTestStatus';
import { prisma } from '@/lib/db';
import { jiraConfig, jiraLinkSelect, presentJiraLink } from '@/lib/measureJira';
import { measureReviewBasis, measureReviewOrder } from '@/lib/measureReviews';
import { readFrozenDiagramSnapshots, readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { readReleaseBasis, readReleaseGate } from '@/lib/releaseCompliance';
import { collectMeasureEntries, hasLinkedCiTests, measureWorkItems } from '@/utils/measureWorklist';
import { measureEvidenceFiles } from '@/utils/measureEvidence';
import { compareMeasurePlans, measurePlanSnapshot, readMeasurePlanHistory, type MeasureHistoryCursor, type MeasureHistoryPage } from '@/utils/measureHistory';
import { applyMeasurePlanning, isDateKey, isMyPendingMeasure, localDateKey, measurePlanningRevision, measureTargetKey, parseMeasurePlanning, readMeasurePlanning, sameMeasureDeputy, type MeasurePlanningState, type PersonalMeasure } from '@/utils/measurePlanning';
import { measureReviewStatus } from '@/utils/measureReview';
import type { Prisma } from '@/generated/prisma/client';
import { visibleProjectIds } from './projects';

function validId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 200;
}

export async function getMeasurePlanningHistory(
  target: { diagramId: string; componentId: string; measureId: string },
  before: MeasureHistoryCursor | null = null,
): Promise<MeasureHistoryPage> {
  const { user } = await requireSession();
  if (!target || ![target.diagramId, target.componentId, target.measureId].every(validId)) throw new Error('Invalid measure');
  const diagram = await prisma.diagram.findUnique({
    where: { id: target.diagramId, deletedAt: null }, select: { projectId: true },
  });
  if (!diagram) throw new Error('Diagram not found');
  await assertProjectAccess(diagram.projectId, user.id);

  let older: Prisma.AuditLogEntryWhereInput | undefined;
  if (before !== null) {
    if (!validId(before.id) || typeof before.createdAt !== 'string' || before.createdAt.length !== 24) {
      throw new Error('Invalid history cursor');
    }
    const date = new Date(before.createdAt);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== before.createdAt) throw new Error('Invalid history cursor');
    older = { OR: [{ createdAt: { lt: date } }, { createdAt: date, id: { lt: before.id } }] };
  }

  const pageSize = 15;
  const records = await prisma.auditLogEntry.findMany({
    where: {
      action: 'measure.plan', targetType: 'measure', targetId: target.measureId,
      AND: [
        { details: { path: ['projectId'], equals: diagram.projectId } },
        { details: { path: ['diagramId'], equals: target.diagramId } },
        { details: { path: ['componentId'], equals: target.componentId } },
        ...(older ? [older] : []),
      ],
    },
    select: { id: true, createdAt: true, actorId: true, details: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize + 1,
  });
  const page = records.slice(0, pageSize).map((record) => ({ ...record, details: record.details as Record<string, unknown> }));
  const legacyIds = [...new Set(page.flatMap(({ actorId, details }) =>
    [details.actorName ? null : actorId, typeof details.owner === 'string' ? null : details.ownerUserId].filter(validId)))];
  const versionIds = [...new Set(page.map(({ details }) => details.versionId).filter(validId))];
  const [members, versions] = await Promise.all([
    legacyIds.length ? prisma.user.findMany({
      where: { ...assignableProjectMember(diagram.projectId), id: { in: legacyIds } }, select: { id: true, name: true },
    }) : [],
    versionIds.length ? prisma.projectVersion.findMany({
      where: { projectId: diagram.projectId, id: { in: versionIds } }, select: { id: true, number: true },
    }) : [],
  ]);
  const names = new Map(members.map(({ id, name }) => [id, name]));
  const numbers = new Map(versions.map(({ id, number }) => [id, number]));
  const entries = page.map(({ id, createdAt, actorId, details }) => ({
    id, createdAt: createdAt.toISOString(),
    actorName: typeof details.actorName === 'string' && details.actorName ? details.actorName : names.get(actorId ?? '') ?? null,
    versionNumber: validId(details.versionId) ? numbers.get(details.versionId) ?? null : null,
    ...readMeasurePlanHistory(details, validId(details.ownerUserId) ? names.get(details.ownerUserId) : undefined),
  }));
  const last = entries.at(-1);
  return { entries, next: last && records.length > pageSize ? { id: last.id, createdAt: last.createdAt } : null };
}

export async function getProductMeasureWorklist(projectId: string, versionId?: string) {
  if (!validId(projectId) || (versionId !== undefined && !validId(versionId))) throw new Error('Invalid product or version');
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const versions = await prisma.projectVersion.findMany({
    where: { projectId, status: { in: ['active', 'frozen'] } },
    select: { id: true, number: true, status: true, label: true, frozenAt: true },
    orderBy: { number: 'desc' },
  });
  const selected = versionId ? versions.find(({ id }) => id === versionId) : versions.find(({ status }) => status === 'active');
  if (!selected) return { versions, list: null };
  const frozen = selected.status === 'frozen';
  const canEdit = !frozen && await canWriteProject(projectId, session.user.id);
  const [diagrams, assignees, archived] = await Promise.all([
    frozen ? readFrozenDiagramSnapshots(projectId, [selected.id]) : readMeasureDiagrams([projectId]),
    canEdit ? prisma.user.findMany({ where: assignableProjectMember(projectId), select: { id: true, name: true, email: true }, orderBy: [{ name: 'asc' }, { email: 'asc' }] }) : [],
    frozen ? prisma.projectVersion.findUnique({
      where: { id: selected.id, projectId, status: 'frozen' }, select: { frozenCiTestRuns: true },
    }) : null,
  ]);
  const entries = collectMeasureEntries(diagrams);
  const ids = [...new Set(entries.flatMap(({ measure }) => (measure.evidenceFiles ?? []).map(({ id }) => id)))];
  const [ci, files, reviews, jiraLinks] = await Promise.all([
    frozen ? readFrozenCiTestRuns(archived?.frozenCiTestRuns)
      : hasLinkedCiTests(entries) ? readCiTestRuns(projectId, selected.id) : [],
    ids.length ? prisma.measureEvidence.findMany({
      where: { id: { in: ids }, projectId },
      select: { id: true, name: true, size: true, diagramId: true, measureId: true, removedAt: true },
    }) : [],
    prisma.measureReview.findMany({
      where: { versionId: selected.id, projectId },
      distinct: ['diagramId', 'componentId', 'measureId'], orderBy: measureReviewOrder,
      select: { diagramId: true, componentId: true, measureId: true, basis: true, decision: true },
    }),
    prisma.measureJiraLink.findMany({
      where: { versionId: selected.id, projectId }, select: { diagramId: true, componentId: true, measureId: true, ...jiraLinkSelect },
    }),
  ]);
  const records = new Map(files.map((file) => [file.id, file]));
  const reviewsByMeasure = new Map(reviews.map((review) => [measureTargetKey(review), review]));
  const jiraByMeasure = new Map(jiraLinks.map((link) => [measureTargetKey(link), link]));
  if (!frozen && !await prisma.projectVersion.findFirst({ where: { id: selected.id, status: 'active' }, select: { id: true } })) {
    return { versions, list: null };
  }
  return {
    versions,
    list: {
      version: selected, canEdit, assignees, userId: session.user.id, canSyncJira: canEdit && !!jiraConfig(projectId),
      items: measureWorkItems(entries, ci).map((item, index) => {
        const { measure, tests } = entries[index];
        const evidenceFiles = measureEvidenceFiles(measure, item.diagramId, records, frozen);
        const review = reviewsByMeasure.get(measureTargetKey(item));
        const basis = review && measureReviewBasis(measure, tests, item.verification, item.verificationTests, evidenceFiles).basis;
        return {
          ...item, evidenceFiles, reviewStatus: basis ? measureReviewStatus(review, basis) : 'none' as const,
          jira: presentJiraLink(jiraByMeasure.get(measureTargetKey(item))),
        };
      }),
      snapshotsMissing: frozen && diagrams.length === 0,
      diagramNamesMissing: frozen && diagrams.some((diagram) => 'nameRecorded' in diagram && !diagram.nameRecorded),
    },
  };
}

export async function getMeasureReleaseBasis(projectId: string, versionId: string) {
  if (!validId(projectId) || !validId(versionId)) throw new Error('Invalid product or version');
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const version = await prisma.projectVersion.findUnique({
    where: { id: versionId, projectId, status: 'frozen' }, select: { complianceSnapshot: true },
  });
  if (!version) throw new Error('Release not found');
  return {
    releaseGate: readReleaseGate(version.complianceSnapshot),
    releaseBasis: readReleaseBasis(version.complianceSnapshot),
  };
}

export async function getMyMeasureWorklist(day?: string): Promise<PersonalMeasure[]> {
  const { user } = await requireSession();
  const today = isDateKey(day) ? day : localDateKey(new Date());
  const visible = await visibleProjectIds(user.id);
  const projects = await prisma.project.findMany({
    where: {
      ...(visible !== null && { id: { in: visible } }),
      versions: { some: { status: 'active' } },
    },
    select: {
      id: true, name: true, teamId: true,
      versions: { where: { status: 'active' }, orderBy: { number: 'desc' }, take: 1, select: { id: true, number: true } },
    },
  });
  const [diagrams, memberships] = await Promise.all([
    readMeasureDiagrams(projects.map(({ id }) => id)),
    prisma.teamMember.findMany({
      where: { userId: user.id, team: { type: { not: 'review' } } }, select: { teamId: true },
    }),
  ]);
  const diagramsByProject = Map.groupBy(diagrams, (diagram) => diagram.projectId);
  const productTeams = new Set(memberships.map(({ teamId }) => teamId));
  const assignments = await Promise.all(projects.map(async ({ id, name, teamId, versions }) => {
    const version = versions[0];
    if (!version) return { items: [], versionId: '' };
    const coverageDay = teamId && productTeams.has(teamId) ? today : undefined;
    const entries = collectMeasureEntries(diagramsByProject.get(id) ?? [], user.id, coverageDay);
    const awaitingVerification = entries.filter(({ measure }) => measure.status === 'mitigated' && !measure.riskAccepted);
    const ci = hasLinkedCiTests(awaitingVerification) ? await readCiTestRuns(id, version.id) : [];
    const items = measureWorkItems(entries, ci).filter((item) => isMyPendingMeasure(item, user.id, coverageDay))
      .map(({ plan, verification, verificationTests: _verificationTests, ...item }): PersonalMeasure => ({
        ...item, projectName: name, versionNumber: version.number,
        owner: plan.owner, dueDate: plan.dueDate, status: plan.status, verification,
        ...(plan.deputy?.userId === user.id && { coveringFor: plan.owner }),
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
  { status: 'invalid' | 'missing' | 'version-changed' | 'invalid-assignee' | 'invalid-deputy' };
export async function saveMeasurePlanning(input: ComponentEditTarget & {
  measureId: string; expected: string; planning: unknown;
}): Promise<Result> {
  if (!input || ![input.diagramId, input.versionId, input.componentId, input.measureId].every(validId) ||
      typeof input.expected !== 'string') return { status: 'invalid' };
  const draft = parseMeasurePlanning(input.planning);
  if (!draft) return { status: 'invalid' };

  const result = await editActiveComponent<Result>(input, async (data, user, _requirements, { tx, projectId }) => {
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
        where: { ...assignableProjectMember(projectId), id: draft.ownerUserId }, select: { name: true },
      });
      if (!assignee && draft.ownerUserId !== plan.ownerUserId) return { result: { status: 'invalid-assignee' } };
      owner = assignee?.name ?? plan.owner;
    }
    const ownerChanged = draft.ownerUserId !== plan.ownerUserId;
    let deputy = draft.deputy === undefined ? (ownerChanged ? null : plan.deputy ?? null) : draft.deputy;
    if (deputy && (ownerChanged || !sameMeasureDeputy(deputy, plan.deputy))) {
      const member = await tx.user.findFirst({
        where: { ...assignableProjectMember(projectId), id: deputy.userId }, select: { name: true, email: true },
      });
      if (!member) return { result: { status: 'invalid-deputy' } };
      deputy = { ...deputy, name: (member.name.trim() || member.email).slice(0, 200) };
    }
    const measure = applyMeasurePlanning(current, { ...draft, owner, deputy });
    const updated = readMeasurePlanning(measure);
    const before = measurePlanSnapshot(plan);
    const after = measurePlanSnapshot(updated);
    if (!compareMeasurePlans(before, after).length) return { result: { status: 'saved', plan } };

    await tx.auditLogEntry.create({
      data: {
        action: 'measure.plan', actorId: user.id, targetType: 'measure', targetId: input.measureId,
        createdAt: new Date(),
        details: {
          projectId, diagramId: input.diagramId, componentId: input.componentId, versionId: input.versionId,
          actorName: user.name ?? null, ...after,
          previousOwner: before.owner, previousOwnerUserId: before.ownerUserId,
          previousDueDate: before.dueDate, previousStatus: before.status, previousDeputy: before.deputy ?? null,
        },
      },
    });
    return {
      result: { status: 'saved', plan: updated },
      patch: { measures: measures.map((entry) => entry === current ? measure : entry) },
    };
  });
  if (result.status !== 'saved') return result;
  (globalThis as { io?: Server }).io?.to(input.diagramId).emit('measure-plan-saved', {
    componentId: input.componentId, measureId: input.measureId, plan: result.plan,
  });
  return { status: 'saved', plan: result.plan };
}
