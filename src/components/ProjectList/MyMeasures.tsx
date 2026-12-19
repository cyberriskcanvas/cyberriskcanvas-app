'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, ListChecks, RefreshCw } from 'lucide-react';
import { getMyMeasureWorklist } from '@/actions/measurePlanning';
import { MeasureCsvButton } from '@/components/Dashboard/MeasureCsvButton';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { cn } from '@/utils/cn';
import { addCalendarDays, localDateKey, measureCanvasHref, measureDueFilter, type PersonalMeasure } from '@/utils/measurePlanning';

const filters = ['all', 'overdue', 'dueSoon', 'verification'] as const;
const pageSize = 15;
const buttonClass = 'rounded-md border border-[#e5e1d8] px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const actionClass = cn(buttonClass, 'inline-flex items-center gap-1.5');

export function MyMeasures() {
  const { t } = useMeasurePlanningT();
  const [open, setOpen] = useState(false);

  return (
    <details className="group mb-6 rounded-xl border border-[#e5e1d8] bg-white"
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer items-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold text-[#1a1917] hover:bg-[#faf9f7]">
        <ListChecks size={17} /> {t.personal.title}
        <ChevronDown size={16} className="ml-auto text-[#6b6460] group-open:rotate-180" />
      </summary>
      {open && <MyMeasureList />}
    </details>
  );
}

function MyMeasureList() {
  const { t, language } = useMeasurePlanningT();
  const vt = useVerificationT();
  const [items, setItems] = useState<PersonalMeasure[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [limit, setLimit] = useState(pageSize);

  useEffect(() => {
    let active = true;
    getMyMeasureWorklist().then((result) => {
      if (active) setItems(result);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [refresh]);

  const today = localDateKey(new Date());
  const upcoming = addCalendarDays(today, 7);
  const dateFormat = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const counts = { all: 0, overdue: 0, dueSoon: 0, verification: 0 };
  const rows = (items ?? []).map((item) => ({
    item,
    category: item.status === 'mitigated' ? 'verification' as const : measureDueFilter(item.dueDate, today, upcoming),
  })).sort((a, b) => Number(b.category === 'overdue') - Number(a.category === 'overdue') ||
    (a.item.dueDate ?? '9999-12-31').localeCompare(b.item.dueDate ?? '9999-12-31') ||
    a.item.projectName.localeCompare(b.item.projectName) || a.item.title.localeCompare(b.item.title));
  rows.forEach(({ category }) => {
    counts.all += 1;
    if (category) counts[category] += 1;
  });
  const visible = rows.filter(({ category }) => filter === 'all' || filter === category);

  return (
    <div className="space-y-3 border-t border-[#eeeae4] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#6b6460]">{t.personal.scope}</p>
        <div className="flex flex-wrap gap-2">
          {items && <MeasureCsvButton className={actionClass} count={visible.length} getRows={() => visible.map(({ item }) => item)} />}
          <button type="button" disabled={!items && !loadError} className={actionClass}
            onClick={() => { setItems(null); setLoadError(false); setRefresh((value) => value + 1); }}>
            <RefreshCw size={13} /> {t.reload}
          </button>
        </div>
      </div>
      {loadError && <p role="alert" className="text-sm text-red-700">{t.loadFailed}</p>}
      {!items && !loadError && <p role="status" className="text-sm text-[#6b6460]">{t.loading}</p>}
      {items?.length === 0 && <p className="text-sm text-[#6b6460]">{t.personal.empty}</p>}
      {items && items.length > 0 && <>
        <div className="flex flex-wrap gap-2">
          {filters.map((value) => (
            <button type="button" key={value} aria-pressed={filter === value}
              onClick={() => { setFilter(value); setLimit(pageSize); }}
              className={cn(buttonClass, filter === value && 'border-[#1e293b] bg-[#1e293b] text-white hover:bg-[#334155]')}>
              {value === 'all' ? t.personal.all : t.filters[value]} <span className="ml-1 tabular-nums">{counts[value]}</span>
            </button>
          ))}
        </div>
        {visible.length === 0 && <p className="text-sm text-[#6b6460]">{t.noMatches}</p>}
        <ul className="divide-y divide-[#eeeae4]">
          {visible.slice(0, limit).map(({ item, category }) => (
            <li key={JSON.stringify([item.diagramId, item.componentId, item.measureId])} className="flex flex-wrap justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <Link href={measureCanvasHref(item)} className="inline-flex items-center gap-1 break-words text-sm font-medium text-indigo-700 hover:underline">
                  {item.title} <ArrowUpRight size={13} className="shrink-0" />
                </Link>
                <div className="break-words text-xs text-[#6b6460]">
                  <Link href={`/diagram/${encodeURIComponent(item.diagramId)}/dashboard?tab=measures&filter=mine`}
                    aria-label={t.personal.openProduct(item.projectName)} className="font-medium text-indigo-700 hover:underline">
                    {item.projectName}
                  </Link>
                  {' · '}{item.diagramName}{' · '}{item.componentLabel}
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {item.dueDate && <time dateTime={item.dueDate} className={cn('text-[#6b6460]', category === 'overdue' && 'font-medium text-red-700')}>
                  {dateFormat.format(new Date(item.dueDate))}
                </time>}
                <span className={cn('rounded px-1.5 py-0.5', category === 'overdue' ? 'bg-red-50 text-red-700' : 'bg-[#f4f1ec] text-[#3d3a36]')}>
                  {category === 'verification' ? vt.statuses[item.verification] : category === 'overdue' ? t.filters.overdue : t.statuses[item.status]}
                </span>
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
