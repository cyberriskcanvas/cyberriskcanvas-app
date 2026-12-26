'use client';

import { useEffect, useState } from 'react';
import { getMeasurePlanningHistory } from '@/actions/measurePlanning';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { formatLocalDateTime, formatUtcDate } from '@/utils/dateFormat';
import type { MeasureHistoryChange, MeasureHistoryEntry, MeasureHistoryCursor } from '@/utils/measureHistory';
import type { MeasureWorkItem } from '@/utils/measurePlanning';

export function MeasureHistoryDialog({ item, onClose }: { item: MeasureWorkItem; onClose: () => void }) {
  const { t, language } = useMeasurePlanningT();
  const [entries, setEntries] = useState<MeasureHistoryEntry[] | null>(null);
  const [cursor, setCursor] = useState<MeasureHistoryCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { diagramId, componentId, measureId } = item;

  useEffect(() => {
    let active = true;
    getMeasurePlanningHistory({ diagramId, componentId, measureId }).then((page) => {
      if (!active) return;
      setEntries(page.entries);
      setCursor(page.next);
    }).catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [diagramId, componentId, measureId]);

  async function loadMore() {
    setLoading(true);
    setError(false);
    try {
      const page = await getMeasurePlanningHistory({ diagramId, componentId, measureId }, cursor);
      setEntries((current) => cursor ? [...(current ?? []), ...page.entries] : page.entries);
      setCursor(page.next);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  function displayValue(change: MeasureHistoryChange, value: 'previous' | 'current') {
    if (change.field === 'owner') return change[value] ?? t.unassigned;
    if (change.field === 'deputy') {
      const deputy = change[value];
      return deputy ? `${deputy.name} · ${formatUtcDate(new Date(deputy.startsOn), language)} – ${formatUtcDate(new Date(deputy.endsOn), language)}` : t.coverage.none;
    }
    if (change.field === 'status') return change[value] ? t.statuses[change[value]] : '—';
    return change[value] ? formatUtcDate(new Date(change[value]), language) : '—';
  }

  return (
    <ModalDialog
      title={t.history.title}
      subtitle={<><span className="block break-words text-sm font-medium text-[#1a1917]">{item.title}</span><span className="block break-words">{item.diagramName} · {item.componentLabel}</span></>}
      closeLabel={t.history.close}
      onClose={onClose}
      widthClass="max-h-[85dvh] max-w-xl overflow-auto"
    >
      <div className="p-4 sm:p-5">
        <p className="text-xs text-[#6b6460]">{t.history.scope}</p>
        {entries?.length === 0 && <p className="mt-3 text-sm text-[#6b6460]">{t.history.empty}</p>}
        {entries && entries.length > 0 && (
          <ol className="mt-3 divide-y divide-[#eeeae4] border-y border-[#eeeae4]">
            {entries.map((entry) => (
              <li key={entry.id} className="space-y-1.5 py-3">
                <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-[#6b6460]">
                  <time dateTime={entry.createdAt}>{formatLocalDateTime(entry.createdAt, language, 'medium')}</time>
                  <span>· {entry.actorName ?? t.history.unknownActor}</span>
                  {entry.versionNumber !== null && <span>· {t.history.version(entry.versionNumber)}</span>}
                </p>
                {entry.recordedValues && <p className="text-xs text-[#6b6460]">{t.history.recordedValues}</p>}
                <dl className="space-y-1 text-sm">
                  {entry.changes.map((change) => (
                    <div key={change.field} className="flex flex-wrap gap-x-2 break-words">
                      <dt className="font-medium">{t[change.field]}</dt>
                      <dd className="min-w-0">
                        {change.previous !== undefined && <>
                          <span className="text-[#6b6460]">{displayValue(change, 'previous')}</span>
                          {' → '}
                        </>}
                        {displayValue(change, 'current')}
                        {'accountChanged' in change && change.accountChanged && displayValue(change, 'previous') === displayValue(change, 'current') &&
                          <span className="ml-1 text-xs text-[#6b6460]">({t.history.accountChanged})</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        )}
        {loading && <p role="status" className="mt-3 text-sm text-[#6b6460]">{t.history.loading}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{t.history.error}</p>}
        {(cursor || error) && (
          <button type="button" disabled={loading} onClick={loadMore}
            className="mt-3 rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm hover:bg-[#f4f1ec] disabled:opacity-50">
            {error ? t.history.retry : t.history.more}
          </button>
        )}
      </div>
    </ModalDialog>
  );
}
