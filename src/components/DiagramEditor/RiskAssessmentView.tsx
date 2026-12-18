'use client';

import { useMemo, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useDiagramStore } from '@/store/diagramStore';
import { aggregateDiagram } from '@/utils/aggregateDiagram';
import { cn } from '@/utils/cn';

const views = ['risks', 'threats', 'measures', 'assets'] as const;
type View = (typeof views)[number];
type Row = { id: string; componentId: string; componentLabel: string; cells: string[] };

export function RiskAssessmentView({ onOpenComponent }: {
  onOpenComponent: (componentId: string, tab: View) => void;
}) {
  const t = useRiskAssessmentT();
  const nodes = useDiagramStore((state) => state.nodes);
  const [view, setView] = useState<View>('risks');
  const [search, setSearch] = useState('');
  const summary = useMemo(() => aggregateDiagram(nodes), [nodes]);
  const ratedThreats = new Set(summary.risks.map((risk) => JSON.stringify([risk.componentId, risk.threatId])));

  const columns = {
    risks: [t.columns.risk, t.columns.rating, t.columns.status],
    threats: [t.columns.threat, 'STRIDE', t.columns.status],
    measures: [t.columns.measure, t.columns.status, t.columns.owner, t.columns.dueDate],
    assets: [t.columns.asset, t.columns.category],
  }[view];

  const rowsByView: Record<View, Row[]> = {
    risks: [...summary.risks].sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact).map((risk) => ({
      ...risk,
      cells: [risk.threatName ?? '—', `${t.levels[risk.level]} (${risk.likelihood * risk.impact})`, t.status[risk.acceptedBy ? 'risk-accepted' : risk.status] ?? '—'],
    })),
    threats: summary.components.flatMap(({ id, label, data }) => (data.threats ?? []).map((threat) => ({
      id: threat.id, componentId: id, componentLabel: label,
      cells: [threat.name, threat.stride, threat.draft ? t.draft : ratedThreats.has(JSON.stringify([id, threat.id])) ? t.assessed : t.needsRating],
    }))),
    measures: summary.measures.map((measure) => ({
      ...measure,
      cells: [measure.title, t.status[measure.status] ?? '—', measure.owner || '—', measure.dueDate || '—'],
    })),
    assets: summary.assets.map((asset) => ({
      ...asset,
      cells: [asset.name, asset.category ?? '—'],
    })),
  };
  const query = search.trim().toLocaleLowerCase();
  const visibleRows = rowsByView[view].filter((row) =>
    [row.componentLabel, ...row.cells].some((value) => value.toLocaleLowerCase().includes(query)),
  );

  return (
    <main className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[90rem]">
        <h1 className="text-xl font-semibold text-[#1a1917]">{t.title}</h1>
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1">
            {views.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={view === item}
                onClick={() => setView(item)}
                className={cn('rounded-md px-3 py-1.5 text-sm font-medium',
                  view === item ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#eeeae4]')}
              >
                {t.views[item]} <span className="ml-1 tabular-nums">{rowsByView[item].length}</span>
              </button>
            ))}
          </div>
          <label className="flex w-full items-center gap-2 rounded-md border border-[#ded9cf] bg-white px-3 py-1.5 sm:w-64">
            <Search size={16} className="shrink-0 text-[#6b6460]" />
            <input
              type="search"
              aria-label={t.search}
              placeholder={t.search}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 text-sm"
            />
          </label>
        </div>
        <div className="overflow-x-auto rounded-lg border border-[#e5e1d8] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#e5e1d8] bg-[#f4f1ec] text-xs text-[#6b6460]">
              <tr>
                {[t.columns.component, ...columns].map((column) => <th key={column} scope="col" className="px-3 py-3">{column}</th>)}
                <th scope="col" className="sr-only">{t.openInCanvas}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {visibleRows.map((row) => (
                <tr key={JSON.stringify([row.componentId, row.id])} className="hover:bg-[#faf9f7]">
                  <th scope="row" className="px-3 py-2.5 font-medium">{row.componentLabel}</th>
                  {row.cells.map((cell, index) => <td key={columns[index]} className="px-3 py-2.5">{cell}</td>)}
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenComponent(row.componentId, view)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4]"
                    >
                      {t.openInCanvas} <ArrowUpRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 2} className="px-3 py-10 text-center text-[#6b6460]">
                    {rowsByView[view].length === 0 ? t.empty : t.noMatches}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
