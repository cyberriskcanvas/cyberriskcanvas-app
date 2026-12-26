'use client';

import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { cn } from '@/utils/cn';
import { isMeasureEscalated, type MeasureAttention } from '@/utils/measureDeadlines';

export function MeasureDeadline({ dueDate, attention, archivedOverdue, dateFormat }: {
  dueDate: string | null;
  attention: MeasureAttention | null;
  archivedOverdue: boolean;
  dateFormat: Intl.DateTimeFormat;
}) {
  const { t } = useMeasurePlanningT();
  if (!dueDate) return '—';
  const label = attention ? t.deadlines[attention] : archivedOverdue ? t.archive.overdue : null;
  const urgent = isMeasureEscalated(attention) || attention === 'overdue' || archivedOverdue;
  return (
    <span className={cn(urgent && 'text-red-700', attention === 'dueToday' && 'text-amber-900')}>
      <time dateTime={dueDate} className="whitespace-nowrap">{dateFormat.format(new Date(dueDate))}</time>
      {label && <span className="block text-xs font-medium">{label}</span>}
    </span>
  );
}
