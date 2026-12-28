'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { listComponentLibraryUsages } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useDiagramStore } from '@/store/diagramStore';
import type { ComponentLibraryEntrySummary } from '@/utils/componentLibrary';

export function ComponentLibraryUsages({ entry, projectId, refresh, onNavigate }: {
  entry: ComponentLibraryEntrySummary; projectId: string; refresh: number; onNavigate: () => void;
}) {
  const t = useComponentLibraryT();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listComponentLibraryUsages>> | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const entryId = entry.id;

  useEffect(() => {
    let active = true;
    setError(false);
    listComponentLibraryUsages(projectId, entryId).then((result) => { if (active) setRows(result); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [entryId, projectId, refresh, retry]);

  if (error) return <p role="alert" className="mt-2 text-sm text-red-700">{t.usagesFailed}{' '}
    <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>{t.retry}</button>
  </p>;
  if (!rows) return <p role="status" className="mt-2 text-sm text-[#6b6460]">{t.loading}</p>;
  if (!rows.length) return <p className="mt-2 text-sm text-[#6b6460]">{t.noUsages}</p>;
  return (
    <ul className="mt-2 max-h-48 divide-y divide-[#eeeae4] overflow-auto text-sm">
      {rows.map((row) => <li key={JSON.stringify([row.diagramId, row.componentId])} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
        <div className="min-w-0 break-words">
          <Link className="font-medium text-indigo-800 hover:underline" href={`/diagram/${encodeURIComponent(row.diagramId)}?component=${encodeURIComponent(row.componentId)}`}
            onNavigate={() => {
              const store = useDiagramStore.getState();
              if (store.diagramId === row.diagramId) store.openNodeTab(row.componentId, 'overview');
              onNavigate();
            }}>
            {row.component}
          </Link>
          <p className="text-xs text-[#6b6460]">{row.project === row.diagram ? row.project : `${row.project} / ${row.diagram}`}</p>
        </div>
        <div className="text-xs text-[#6b6460]">
          {t.usedVersion(row.version)}
          {row.additionsThrough > row.version && ` · ${t.additionsThrough(row.additionsThrough)}`}
          {row.latestRevision > row.version && ` · ${t.latestRevision(row.latestRevision)}`}
          {entry.latestVersion > row.additionsThrough && <span className="ml-1 font-medium text-indigo-800">{t.updateAvailable(entry.latestVersion)}</span>}
        </div>
      </li>)}
    </ul>
  );
}
