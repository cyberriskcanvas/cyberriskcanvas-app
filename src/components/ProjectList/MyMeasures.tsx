'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, ListChecks, RefreshCw } from 'lucide-react';
import { getMyMeasureWorklist } from '@/actions/measurePlanning';
import { useLocalDay } from '@/hooks/useLocalDay';
import { MeasureCsvButton } from '@/components/Dashboard/MeasureCsvButton';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { cn } from '@/utils/cn';
import { formatUtcDate } from '@/utils/dateFormat';
import { measureCanvasHref, measureDueFilter, measureWorklistHref, type PersonalMeasure } from '@/utils/measurePlanning';
import { isMeasureEscalated, measureDeadlineAttention, measureDeadlineWindow, type MeasureAttention } from '@/utils/measureDeadlines';

const filters = ['all', 'overdue', 'dueSoon', 'verification', 'escalated'] as const;
const pageSize = 15;
const buttonClass = 'rounded-md border border-[#e5e1d8] px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const actionClass = cn(buttonClass, 'inline-flex items-center gap-1.5');

export function MyMeasures({ embedded = false, onReminderCount }: {
  embedded?: boolean;
  onReminderCount?: (count: number) => void;
} = {}) {
  const { t } = useMeasurePlanningT();
  const day = useLocalDay();
  const deadlineWindow = useMemo(() => measureDeadlineWindow(day), [day]);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PersonalMeasure[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    getMyMeasureWorklist(day).then((result) => {
      if (active) { setItems(result); setLoadError(false); }
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [day, refresh]);

  const rows = useMemo(() => (items ?? []).map((item) => ({
    item,
    category: item.status === 'mitigated' ? 'verification' as const : measureDueFilter(item.dueDate, deadlineWindow.today, deadlineWindow.upcoming),
    attention: measureDeadlineAttention(item, deadlineWindow),
  })).sort((a, b) => Number(isMeasureEscalated(b.attention)) - Number(isMeasureEscalated(a.attention)) ||
    Number(b.category === 'overdue') - Number(a.category === 'overdue') ||
    (a.item.dueDate ?? '9999-12-31').localeCompare(b.item.dueDate ?? '9999-12-31') ||
    a.item.projectName.localeCompare(b.item.projectName) || a.item.title.localeCompare(b.item.title)), [items, deadlineWindow]);
  const reminderCount = rows.filter(({ attention }) => attention !== null).length;

  useEffect(() => {
    onReminderCount?.(reminderCount);
  }, [onReminderCount, reminderCount]);

  if (embedded) {
    return (
      <MyMeasureList rows={rows} loaded={items !== null} loadError={loadError}
        onReload={() => { setItems(null); setLoadError(false); setRefresh((value) => value + 1); }} />
    );
  }

  return (
    <details className="group mb-6 rounded-xl border border-[#e5e1d8] bg-white"
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold text-[#1a1917] hover:bg-[#faf9f7]">
        <ListChecks size={17} className="shrink-0" /> {t.personal.title}
        {reminderCount > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
          {t.deadlines.reminderCount(reminderCount)}
        </span>}
        <ChevronDown size={16} className="ml-auto shrink-0 text-[#6b6460] group-open:rotate-180" />
      </summary>
      {open && <MyMeasureList rows={rows} loaded={items !== null} loadError={loadError}
        onReload={() => { setItems(null); setLoadError(false); setRefresh((value) => value + 1); }} />}
    </details>
  );
}

function MyMeasureList({ rows, loaded, loadError, onReload }: {
  rows: { item: PersonalMeasure; category: 'verification' | 'overdue' | 'dueSoon' | null; attention: MeasureAttention | null }[];
  loaded: boolean;
  loadError: boolean;
  onReload: () => void;
}) {
  const { t, language } = useMeasurePlanningT();
  const vt = useVerificationT();
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [limit, setLimit] = useState(pageSize);

  const counts = { all: rows.length, overdue: 0, dueSoon: 0, verification: 0, escalated: 0 };
  rows.forEach(({ category, attention }) => {
    if (category) counts[category] += 1;
    if (isMeasureEscalated(attention)) counts.escalated += 1;
  });
  const visible = rows.filter(({ category, attention }) => filter === 'all' || filter === category ||
    (filter === 'escalated' && isMeasureEscalated(attention)));

  return (
    <div className="space-y-3 border-t border-[#eeeae4] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#6b6460]">{t.personal.scope}</p>
        <div className="flex flex-wrap gap-2">
          {loaded && <MeasureCsvButton className={actionClass} count={visible.length} getRows={() => visible.map(({ item }) => item)} />}
          <button type="button" disabled={!loaded && !loadError} className={actionClass} onClick={onReload}>
            <RefreshCw size={13} /> {t.reload}
          </button>
        </div>
      </div>
      {loadError && <p role="alert" className="text-sm text-red-700">{t.loadFailed}</p>}
      {!loaded && !loadError && <p role="status" className="text-sm text-[#6b6460]">{t.loading}</p>}
      {loaded && rows.length === 0 && <p className="text-sm text-[#6b6460]">{t.personal.empty}</p>}
      {rows.length > 0 && <>
        <div className="flex flex-wrap gap-2">
          {filters.filter((value) => value !== 'escalated' || counts.escalated > 0 || filter === value).map((value) => (
            <button type="button" key={value} aria-pressed={filter === value}
              onClick={() => { setFilter(value); setLimit(pageSize); }}
              className={cn(buttonClass, filter === value && 'border-[#1e293b] bg-[#1e293b] text-white hover:bg-[#334155]')}>
              {value === 'all' ? t.personal.all : value === 'escalated' ? t.deadlines.escalations : t.filters[value]} <span className="ml-1 tabular-nums">{counts[value]}</span>
            </button>
          ))}
        </div>
        {visible.length === 0 && <p className="text-sm text-[#6b6460]">{t.noMatches}</p>}
        <ul className="divide-y divide-[#eeeae4]">
          {visible.slice(0, limit).map(({ item, category, attention }) => (
            <li key={JSON.stringify([item.diagramId, item.componentId, item.measureId])} className="flex flex-wrap justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <Link href={measureCanvasHref(item)} className="inline-flex items-center gap-1 break-words text-sm font-medium text-indigo-700 hover:underline">
                  {item.title} <ArrowUpRight size={13} className="shrink-0" />
                </Link>
                <div className="break-words text-xs text-[#6b6460]">
                  <Link href={measureWorklistHref(item, { filter: 'mine' })}
                    aria-label={t.personal.openProduct(item.projectName)} className="font-medium text-indigo-700 hover:underline">
                    {item.projectName}
                  </Link>
                  {' · '}{item.diagramName}{' · '}{item.componentLabel}
                </div>
                {item.coveringFor !== undefined && <p className="mt-1 break-words text-xs font-medium text-indigo-800">
                  {t.coverage.forOwner(item.coveringFor)}
                </p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {item.dueDate && <time dateTime={item.dueDate} className={cn('text-[#6b6460]', category === 'overdue' && 'font-medium text-red-700')}>
                  {formatUtcDate(new Date(item.dueDate), language)}
                </time>}
                <span className="rounded bg-[#f4f1ec] px-1.5 py-0.5 text-[#3d3a36]">
                  {category === 'verification' ? vt.statuses[item.verification] : t.statuses[item.status]}
                </span>
                {attention && <span className={cn('rounded px-1.5 py-0.5', category === 'overdue'
                  ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-900')}>
                  {t.deadlines[attention]}
                </span>}
              </div>
            </li>
          ))}
        </ul>
        {visible.length > limit && <button type="button" className={buttonClass} onClick={() => setLimit((value) => value + pageSize)}>
          {t.personal.more(Math.min(pageSize, visible.length - limit))}
        </button>}
      </>}
    </div>
  );
}
