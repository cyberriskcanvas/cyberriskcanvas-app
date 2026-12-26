'use client';

import Link from 'next/link';
import { Building2, CheckCircle2, Circle, CircleDot, ChevronRight } from 'lucide-react';
import type { Portfolio, PortfolioRow } from '@/actions/portfolio';
import { usePortfolioT } from '@/i18n/portfolio';
import { useOrganisationT } from '@/i18n/organisation';
import { useJourneyT } from '@/i18n/journey';
import { cn } from '@/utils/cn';
import { portfolioHistory, totalPortfolioIndicators, type PortfolioSnapshotRow } from '@/utils/portfolio';

const CLASS_LABEL: Record<string, string> = { default: 'Default', 'class-i': 'I', 'class-ii': 'II', critical: 'Critical' };

function Chip({ tone, children }: { tone: 'ok' | 'bad' | 'warn' | 'muted'; children: React.ReactNode }) {
  const style = { ok: 'bg-green-50 text-green-700', bad: 'bg-red-50 text-red-700', warn: 'bg-amber-50 text-amber-700', muted: 'bg-[#f4f1ec] text-[#6b6460]' }[tone];
  return <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold', style)}>{children}</span>;
}

function gateChip(row: PortfolioRow, t: ReturnType<typeof usePortfolioT>['t']) {
  const g = row.summary.gate;
  return <Chip tone={g === 'pass' ? 'ok' : g === 'fail' ? 'bad' : 'muted'}>{t.gate[g]}</Chip>;
}

export function PortfolioOverview({ rows, products, snapshots }: { rows: PortfolioRow[]; products: number; snapshots: PortfolioSnapshotRow[] }) {
  const { t, lang } = usePortfolioT();
  const indicators = rows.flatMap(({ indicators }) => indicators ? [indicators] : []);
  const totals = totalPortfolioIndicators(indicators);
  const active = indicators.length;
  const history = portfolioHistory(snapshots, new Set(rows.filter(({ indicators }) => indicators).map(({ projectId }) => projectId)));
  const date = new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const metrics = [
    [t.products, products], [t.critical, totals.critical], [t.overdue, totals.overdue],
    [t.verified, totals.applicable ? `${totals.verified}/${totals.applicable}` : t.none],
    [t.docs, active ? `${totals.docsReady}/${active}` : t.none],
    [t.sbom, active ? `${totals.hasSbom}/${active}` : t.none], [t.expiring, totals.expiring],
  ];
  return <section aria-labelledby="portfolio-heading" className="mb-6">
    <h2 id="portfolio-heading" className="mb-3 text-base font-semibold">{t.portfolio}</h2>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {metrics.map(([label, value], index) => <div key={label} className="rounded-lg border border-[#e5e1d8] bg-white px-3 py-2.5">
        <dt className="text-xs text-[#6b6460]">{label}</dt>
        <dd className="mt-1 text-lg font-semibold tabular-nums text-[#1a1917]">{index === 0 || active ? value : t.none}</dd>
      </div>)}
    </dl>
    <p className="mt-2 text-xs text-[#6b6460]">{t.basis}</p>
    <details className="mt-3 rounded-lg border border-[#e5e1d8] bg-white p-3">
      <summary className="cursor-pointer text-sm font-medium">{t.history}</summary>
      <p className="mt-2 text-xs text-[#6b6460]">{history.length ? t.historyBasis : t.historyEmpty}</p>
      {history.length > 0 && <div className="mt-2 max-h-80 overflow-auto">
        <table className="w-full text-left text-xs" aria-label={t.history}>
          <thead className="sticky top-0 bg-[#faf9f7]">
            <tr>{[t.day, t.coverage, t.critical, t.overdue, t.verified, t.docs, t.sbom, t.expiring].map((label) =>
              <th key={label} scope="col" className="px-2 py-2">{label}</th>)}</tr>
          </thead>
          <tbody>
            {history.map(({ day, coverage, totals }) => <tr key={day} className="border-t border-[#eeeae4] tabular-nums">
              <th scope="row" className="whitespace-nowrap px-2 py-2 font-medium">{date.format(new Date(day))}</th>
              <td className="px-2 py-2">{coverage}/{active}</td>
              {(totals ? [totals.critical, totals.overdue, totals.applicable ? `${totals.verified}/${totals.applicable}` : t.none,
                `${totals.docsReady}/${active}`, `${totals.hasSbom}/${active}`, totals.expiring] : Array(6).fill(t.none))
                .map((value, index) => <td key={index} className="px-2 py-2">{value}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>}
    </details>
  </section>;
}

function ProductIndicators({ row }: { row: PortfolioRow }) {
  const { t } = usePortfolioT();
  const s = row.indicators;
  if (!s) return null;
  const entries = [[t.critical, s.critical], [t.overdue, s.overdue], [t.expiring, s.expiring]] as const;
  return <ul className="flex flex-wrap gap-1.5">
    {entries.filter(([, count]) => count > 0).map(([label, count]) => <li key={label}><Chip tone="warn">{label} · {count}</Chip></li>)}
    {s.applicable > 0 && <li><Chip tone="muted">{t.verified} · {s.verified}/{s.applicable}</Chip></li>}
  </ul>;
}

/** The organisation next to the products: its own five stations, one click to the area. */
export function OrganisationStrip({ stations }: { stations: Portfolio['org'] }) {
  const { t } = usePortfolioT();
  const ot = useOrganisationT().t;
  return (
    <section className="mb-6 rounded-xl border border-[#e5e1d8] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1e293b]"><Building2 size={16} className="text-white" /></div>
          <div>
            <h2 className="text-sm font-semibold text-[#1a1917]">{t.orgTitle}</h2>
            <p className="text-[11px] text-[#6b6460]">{t.orgHint}</p>
          </div>
        </div>
        <Link href="/organisation" className="flex items-center gap-1 rounded-lg border border-[#e5e1d8] px-3 py-1.5 text-xs font-medium text-[#3d3a36] hover:bg-[#f4f1ec]">
          {t.orgOpen} <ChevronRight size={13} />
        </Link>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {stations.map((s) => (
          <li key={s.id}>
            <Link href="/organisation" className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium', s.status === 'done' ? 'border-green-200 bg-green-50 text-green-800' : s.status === 'progress' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-[#e5e1d8] text-[#6b6460]')}>
              {s.status === 'done' ? <CheckCircle2 size={12} /> : s.status === 'progress' ? <CircleDot size={12} /> : <Circle size={12} />}
              {ot.stations[s.id].title}
              <span className="opacity-70">{ot.progress(s.done, s.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Status block of a product card: roadmap progress and the chips that matter. */
export function ProductStatus({ row }: { row: PortfolioRow }) {
  const { t } = usePortfolioT();
  const stationT = useJourneyT().stations;
  const s = row.summary;
  const pct = s.stationsTotal ? Math.round((s.stationsDone / s.stationsTotal) * 100) : 0;
  return (
    <div className="mt-3 space-y-2">
      <div>
        <div className="mb-1 flex items-center justify-between text-[11px] text-[#6b6460]">
          <span className="font-medium">{t.roadmap(s.stationsDone, s.stationsTotal)}</span>
          <span className="truncate pl-2">{s.currentStation ? stationT[s.currentStation].title : t.allDone}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#f0ede6]"><div className="h-full rounded-full bg-[#1e293b]" style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {gateChip(row, t)}
        {s.openHigh !== null && s.openHigh > 0 && <Chip tone="bad">{t.high(s.openHigh)}</Chip>}
        {(s.art14.open > 0 || s.art14.overdue > 0) && <Chip tone={s.art14.overdue > 0 ? 'bad' : 'warn'}>{t.art14(s.art14.open, s.art14.overdue)}</Chip>}
        {s.supportDays !== null && <Chip tone={s.supportDays < 0 ? 'bad' : s.supportDays < 180 ? 'warn' : 'muted'}>{t.support(s.supportDays)}</Chip>}
        {s.assessment !== 'none' && <Chip tone={s.assessment === 'approved' ? 'ok' : s.assessment === 'rejected' ? 'bad' : 'muted'}>{t.assessment[s.assessment]}</Chip>}
      </div>
      <ProductIndicators row={row} />
    </div>
  );
}

export function ProductTable({ rows, onOpen }: { rows: PortfolioRow[]; onOpen: (row: PortfolioRow) => void }) {
  const { t } = usePortfolioT();
  const stationT = useJourneyT().stations;
  const c = t.cols;
  return (
    <div className="overflow-x-auto rounded-xl border border-[#e5e1d8] bg-white">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-[#e5e1d8] bg-[#faf9f7] text-[11px] font-semibold uppercase tracking-wide text-[#9b9590]">
          <tr>{[c.product, c.cls, c.version, t.productIndicators, c.roadmap, c.gate, c.high, c.art14, c.support, c.assessment].map((h) => <th key={h} scope="col" className="px-3 py-2.5">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = r.summary;
            return (
              <tr key={r.projectId} onClick={() => onOpen(r)} className="cursor-pointer border-b border-[#f4f1ec] last:border-0 hover:bg-[#faf9f7]">
                <td className="px-3 py-2.5">
                  {r.diagramId ? <Link href={`/diagram/${encodeURIComponent(r.diagramId)}`} onClick={(event) => event.stopPropagation()}
                    className="font-medium text-[#1a1917] hover:underline">{r.name}</Link> : <span className="font-medium">{r.name}</span>}
                  {r.teamName && <span className="ml-2 text-[11px] text-[#9b9590]">{r.teamName}</span>}
                </td>
                <td className="px-3 py-2.5 text-xs text-[#6b6460]">{r.craClass ? CLASS_LABEL[r.craClass] ?? r.craClass : t.none}</td>
                <td className="px-3 py-2.5 text-xs text-[#6b6460]">{r.versionNumber ? `v${r.versionNumber}` : t.none}{r.lastRelease ? ` · ${r.lastRelease}` : ''}</td>
                <td className="min-w-40 px-3 py-2.5"><ProductIndicators row={r} /></td>
                <td className="min-w-40 px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#f0ede6]"><div className="h-full bg-[#1e293b]" style={{ width: `${s.stationsTotal ? (s.stationsDone / s.stationsTotal) * 100 : 0}%` }} /></div>
                    <span className="text-[11px] text-[#6b6460]">{s.stationsDone}/{s.stationsTotal}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[#9b9590]">{s.currentStation ? stationT[s.currentStation].title : t.allDone}</p>
                </td>
                <td className="px-3 py-2.5">{gateChip(r, t)}</td>
                <td className="px-3 py-2.5 text-xs">{s.openHigh === null ? t.none : <span className={s.openHigh > 0 ? 'font-semibold text-red-700' : 'text-[#6b6460]'}>{s.openHigh}</span>}</td>
                <td className="px-3 py-2.5 text-xs">{s.art14.open + s.art14.overdue === 0 ? t.none : <Chip tone={s.art14.overdue > 0 ? 'bad' : 'warn'}>{t.art14(s.art14.open, s.art14.overdue)}</Chip>}</td>
                <td className="px-3 py-2.5 text-xs text-[#6b6460]">{s.supportDays === null ? t.none : t.support(s.supportDays)}</td>
                <td className="px-3 py-2.5 text-xs text-[#6b6460]">{t.assessment[s.assessment] || t.none}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
