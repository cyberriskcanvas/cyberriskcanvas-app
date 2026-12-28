import { addCalendarDays, measureDueFilter, type MeasurePlanning } from './measurePlanning';

export const measureReminderDays = 7;
export const measureEscalationDays = 7;

export function measureDeadlineWindow(today: string) {
  return { today, upcoming: addCalendarDays(today, measureReminderDays), escalationCutoff: addCalendarDays(today, -measureEscalationDays) };
}

export type MeasureAttention = 'unassignedDue' | 'unassignedOverdue' | 'longOverdue' | 'overdue' | 'dueToday' | 'dueSoon';

export function measureDeadlineAttention(
  { status, dueDate }: Pick<MeasurePlanning, 'status' | 'dueDate'>,
  { today, upcoming, escalationCutoff }: ReturnType<typeof measureDeadlineWindow>,
  unassigned = false,
): MeasureAttention | null {
  if ((status !== 'open' && status !== 'in-progress') || !dueDate) return null;
  if (unassigned && dueDate <= today) return dueDate === today ? 'unassignedDue' : 'unassignedOverdue';
  if (dueDate <= escalationCutoff) return 'longOverdue';
  if (dueDate === today) return 'dueToday';
  return measureDueFilter(dueDate, today, upcoming);
}

export function isMeasureEscalated(attention: MeasureAttention | null) {
  return attention === 'unassignedDue' || attention === 'unassignedOverdue' || attention === 'longOverdue';
}
