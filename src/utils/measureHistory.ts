import type { MeasureDeputy } from '@/types';
import { isDateKey, measurePlanStatus, measureStatuses, readMeasureDeputy, sameMeasureDeputy, type MeasurePlanning, type MeasurePlanningState } from './measurePlanning';

type PlanStatus = MeasurePlanning['status'];
type Change<T> = { previous?: T | null; current: T | null };
export type MeasureHistoryChange =
  | ({ field: 'owner'; accountChanged?: boolean } & Change<string>)
  | ({ field: 'deputy'; accountChanged?: boolean } & Change<MeasureDeputy>)
  | ({ field: 'dueDate' } & Change<string>)
  | ({ field: 'status' } & Change<PlanStatus>);

export type MeasureHistoryCursor = { id: string; createdAt: string };
export type MeasureHistoryEntry = MeasureHistoryCursor & {
  actorName: string | null;
  versionNumber: number | null;
  recordedValues: boolean;
  changes: MeasureHistoryChange[];
};
export type MeasureHistoryPage = { entries: MeasureHistoryEntry[]; next: MeasureHistoryCursor | null };

export function measurePlanSnapshot(plan: MeasurePlanningState): MeasurePlanning {
  return {
    owner: plan.owner,
    ownerUserId: plan.ownerUserId,
    ...(plan.deputy && { deputy: plan.deputy }),
    dueDate: plan.dueDate,
    status: measurePlanStatus(plan),
  };
}

export function compareMeasurePlans(previous: MeasurePlanning, current: MeasurePlanning): MeasureHistoryChange[] {
  const changes: MeasureHistoryChange[] = [];
  const accountChanged = previous.ownerUserId !== current.ownerUserId;
  if (previous.owner !== current.owner || accountChanged) {
    changes.push({ field: 'owner', previous: previous.owner || null, current: current.owner || null, accountChanged });
  }
  if (!sameMeasureDeputy(previous.deputy, current.deputy)) {
    changes.push({ field: 'deputy', previous: previous.deputy ?? null, current: current.deputy ?? null,
      accountChanged: !!previous.deputy && !!current.deputy && previous.deputy.userId !== current.deputy.userId });
  }
  if (previous.dueDate !== current.dueDate) changes.push({ field: 'dueDate', previous: previous.dueDate, current: current.dueDate });
  if (previous.status !== current.status) changes.push({ field: 'status', previous: previous.status, current: current.status });
  return changes;
}

function storedStatus(value: unknown): PlanStatus | null {
  return measureStatuses.find((status) => status === value) ?? null;
}

export function readMeasurePlanHistory(details: Record<string, unknown>, legacyOwnerName?: string) {
  const currentStatus = storedStatus(details.status);
  const previousStatus = storedStatus(details.previousStatus);
  const currentDate = isDateKey(details.dueDate) ? details.dueDate : null;
  if (previousStatus && currentStatus && typeof details.previousOwner === 'string' && typeof details.owner === 'string') {
    const changes = compareMeasurePlans({
      owner: details.previousOwner,
      ownerUserId: typeof details.previousOwnerUserId === 'string' ? details.previousOwnerUserId : null,
      deputy: readMeasureDeputy(details.previousDeputy),
      dueDate: isDateKey(details.previousDueDate) ? details.previousDueDate : null,
      status: previousStatus,
    }, {
      owner: details.owner,
      ownerUserId: typeof details.ownerUserId === 'string' ? details.ownerUserId : null,
      deputy: readMeasureDeputy(details.deputy),
      dueDate: currentDate,
      status: currentStatus,
    });
    return { recordedValues: false, changes };
  }

  // Older entries contain the stored plan after an edit, with no preceding values or free-text owner.
  const changes: MeasureHistoryChange[] = [];
  if (legacyOwnerName) changes.push({ field: 'owner', current: legacyOwnerName });
  if (currentDate || details.dueDate === null) changes.push({ field: 'dueDate', current: currentDate });
  if (currentStatus) changes.push({ field: 'status', current: currentStatus });
  return { recordedValues: true, changes };
}
