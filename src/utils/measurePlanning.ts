import type { Measure, MeasureDeputy } from '@/types';
import { isRecordId } from './validation';
import type { VerificationStatus, VerificationTest } from './measureVerification';
import type { MeasureReviewStatus } from './measureReview';

export const measureStatuses = ['open', 'in-progress', 'mitigated', 'risk-accepted'] as const;
export const measureWorkFilters = ['all', 'mine', 'overdue', 'dueSoon', 'verification', 'unassigned', 'review', 'escalated'] as const;
export type MeasureWorkFilter = (typeof measureWorkFilters)[number];

export type MeasurePlanning = {
  owner: string;
  ownerUserId: string | null;
  deputy?: MeasureDeputy | null;
  dueDate: string | null;
  status: Measure['status'];
};
export type MeasurePlanningState = MeasurePlanning & { revision: number; riskAccepted: boolean };
export type MeasureWorkItem = {
  diagramId: string;
  diagramName: string;
  componentId: string;
  componentLabel: string;
  measureId: string;
  title: string;
  plan: MeasurePlanningState;
  verification: VerificationStatus;
  verificationTests: VerificationTest[];
  reviewStatus?: MeasureReviewStatus;
};
export type PersonalMeasure = Omit<MeasureWorkItem, 'plan' | 'verificationTests'> & {
  projectName: string;
  versionNumber: number;
  owner: string;
  coveringFor?: string;
  dueDate: MeasurePlanning['dueDate'];
  status: MeasurePlanning['status'];
};
export type MeasureTarget = Pick<MeasureWorkItem, 'diagramId' | 'componentId' | 'measureId'>;

export function measurePlanStatus(plan: Pick<MeasurePlanningState, 'riskAccepted' | 'status'>) {
  return plan.riskAccepted ? 'risk-accepted' : plan.status;
}

function isStatus(value: unknown): value is Measure['status'] {
  return measureStatuses.some((status) => value === status);
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function readMeasureDeputy(value: unknown): MeasureDeputy | null {
  if (!value || typeof value !== 'object') return null;
  const { userId, name, startsOn, endsOn } = value as Record<string, unknown>;
  if (!isRecordId(userId, { nonBlank: true }) ||
      typeof name !== 'string' || name.length > 200 ||
      !isDateKey(startsOn) || !isDateKey(endsOn) || endsOn < startsOn) return null;
  return { userId, name: name.trim(), startsOn, endsOn };
}

export function sameMeasureDeputy(first?: MeasureDeputy | null, second?: MeasureDeputy | null) {
  if (!first || !second) return !first && !second;
  return first.userId === second.userId && first.name === second.name &&
    first.startsOn === second.startsOn && first.endsOn === second.endsOn;
}

export function isMeasureDeputyOn(deputy: MeasureDeputy | null | undefined, day: string) {
  return !!deputy && deputy.startsOn <= day && day <= deputy.endsOn;
}

export function parseMeasurePlanning(value: unknown): MeasurePlanning | null {
  if (!value || typeof value !== 'object') return null;
  const { owner, ownerUserId, deputy, dueDate, status } = value as Record<string, unknown>;
  if (typeof owner !== 'string' || owner.length > 200 ||
      (ownerUserId !== null && !isRecordId(ownerUserId)) ||
      (dueDate !== null && !isDateKey(dueDate)) || !isStatus(status)) return null;
  const coverage = readMeasureDeputy(deputy);
  if (deputy != null && (!coverage || !ownerUserId || coverage.userId === ownerUserId)) return null;
  return { owner: owner.trim(), ownerUserId, ...(deputy !== undefined && { deputy: coverage }), dueDate, status };
}

export function readMeasurePlanning(measure: Measure): MeasurePlanningState {
  const deputy = readMeasureDeputy(measure.deputy);
  return {
    owner: measure.owner?.trim() ?? '', ownerUserId: measure.ownerUserId ?? null,
    ...(measure.ownerUserId && deputy && measure.ownerUserId !== deputy.userId && { deputy }),
    dueDate: isDateKey(measure.dueDate) ? measure.dueDate : null,
    status: isStatus(measure.status) ? measure.status : 'open',
    revision: measure.planningRevision ?? 0,
    riskAccepted: !!measure.riskAccepted || measure.status === 'risk-accepted',
  };
}

export function measurePlanningRevision(plan: MeasurePlanningState): string {
  return JSON.stringify([plan.revision, plan.owner, plan.ownerUserId, plan.dueDate, plan.status, plan.riskAccepted,
    ...(plan.deputy ? [plan.deputy] : [])]);
}

export function applyMeasurePlanning(measure: Measure, planning: MeasurePlanning): Measure {
  return {
    ...measure,
    owner: planning.owner || undefined,
    ownerUserId: planning.ownerUserId ?? undefined,
    deputy: (planning.deputy === undefined && planning.ownerUserId === (measure.ownerUserId ?? null)
      ? measure.deputy : planning.deputy) ?? undefined,
    dueDate: planning.dueDate ?? undefined,
    status: planning.status,
    planningRevision: (measure.planningRevision ?? 0) + 1,
  };
}

/** Reconcile the task fields when an autosave was prepared before a worklist edit. */
export function preserveMeasurePlanning(incoming: Measure, saved: Measure): Measure {
  if ((incoming.planningRevision ?? 0) >= (saved.planningRevision ?? 0)) return incoming;
  // Keep the status that accompanies an explicit change to a risk acceptance.
  const status = readMeasurePlanning(incoming).riskAccepted !== readMeasurePlanning(saved).riskAccepted
    ? incoming.status : saved.status;
  return {
    ...incoming, status, owner: saved.owner, ownerUserId: saved.ownerUserId, dueDate: saved.dueDate,
    deputy: saved.deputy,
    planningRevision: saved.planningRevision,
  };
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addCalendarDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isOpenMeasure(plan: MeasurePlanningState) {
  return !plan.riskAccepted && (plan.status === 'open' || plan.status === 'in-progress');
}

export function isMyPendingMeasure({ plan, verification }: Pick<MeasureWorkItem, 'plan' | 'verification'>, userId: string, coverageDay?: string) {
  const assigned = plan.ownerUserId === userId ||
    (coverageDay !== undefined && plan.deputy?.userId === userId && isMeasureDeputyOn(plan.deputy, coverageDay));
  return assigned && !plan.riskAccepted && (isOpenMeasure(plan) || verification !== 'verified');
}

export function measureDueFilter(dueDate: string | null, today: string, upcoming: string): 'overdue' | 'dueSoon' | null {
  if (!dueDate) return null;
  if (dueDate < today) return 'overdue';
  return dueDate <= upcoming ? 'dueSoon' : null;
}

export type ScopedMeasureTarget = MeasureTarget & { projectId: string; versionId: string };

export function readMeasureTarget(diagramId: unknown, componentId: unknown, measureId: unknown): MeasureTarget | null {
  if (!isRecordId(diagramId) || !isRecordId(componentId) || !isRecordId(measureId)) return null;
  return { diagramId, componentId, measureId };
}

export function readScopedMeasureTarget(value: ScopedMeasureTarget | null | undefined): ScopedMeasureTarget | null {
  if (!value) return null;
  const { projectId, versionId, diagramId, componentId, measureId } = value;
  const measure = readMeasureTarget(diagramId, componentId, measureId);
  if (!measure || !isRecordId(projectId) || !isRecordId(versionId)) return null;
  return { ...measure, projectId, versionId };
}

export function measureTargetKey({ diagramId, componentId, measureId }: MeasureTarget) {
  return JSON.stringify([diagramId, componentId, measureId]);
}

export function measureCanvasHref({ diagramId, componentId, measureId }: MeasureTarget) {
  const query = new URLSearchParams({ component: componentId, view: 'measures', measure: measureId });
  return `/diagram/${encodeURIComponent(diagramId)}?${query}`;
}

export function measureWorklistHref({ diagramId, componentId, measureId }: MeasureTarget, {
  filter, versionId, dashboardDiagramId = diagramId, commentId,
}: { filter?: MeasureWorkFilter; versionId?: string; dashboardDiagramId?: string; commentId?: string } = {}) {
  const query = new URLSearchParams({ tab: 'measures', component: componentId, measure: measureId });
  if (filter) query.set('filter', filter);
  if (versionId) query.set('version', versionId);
  if (dashboardDiagramId !== diagramId) query.set('measureDiagram', diagramId);
  if (commentId) query.set('discussion', commentId);
  return `/diagram/${encodeURIComponent(dashboardDiagramId)}/dashboard?${query}`;
}

export function matchingWorkFilters(item: MeasureWorkItem, userId: string, today: string, upcoming: string, canCover = false): MeasureWorkFilter[] {
  const filters: MeasureWorkFilter[] = ['all'];
  const { plan } = item;
  if (isMyPendingMeasure(item, userId, canCover ? today : undefined)) filters.push('mine');
  if (isOpenMeasure(plan)) {
    if (!plan.owner && !plan.ownerUserId) filters.push('unassigned');
    const due = measureDueFilter(plan.dueDate, today, upcoming);
    if (due) filters.push(due);
  }
  if (plan.status === 'mitigated' && !plan.riskAccepted && item.verification !== 'verified') filters.push('verification');
  return filters;
}
