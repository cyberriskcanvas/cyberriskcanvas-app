// One product's row in the overview of all products.
import type { Station, StationId } from './deriveJourney';
import type { DiagramNode } from '@/types';
import type { CiLatest } from '@/lib/ciTestStatus';
import { collectMeasureEntries, measureWorkItems } from './measureWorklist';
import { addCalendarDays, isOpenMeasure, measureDueFilter } from './measurePlanning';
import { readRiskPlanning, riskAcceptanceState } from './riskPlanning';

export type PortfolioIndicators = {
  critical: number;
  overdue: number;
  verified: number;
  applicable: number;
  expiring: number;
  docsReady: boolean;
  hasSbom: boolean;
};

export function portfolioIndicators(
  diagrams: { id: string; name: string; nodes: unknown }[], ci: CiLatest[] | null, today: string,
  docsReady: boolean, hasSbom: boolean,
): PortfolioIndicators {
  const until = addCalendarDays(today, 30);
  const measures = measureWorkItems(collectMeasureEntries(diagrams), ci);
  const risks = diagrams.flatMap(({ nodes }) => Array.isArray(nodes)
    ? (nodes as DiagramNode[]).flatMap((node) => node?.data?.risks ?? []) : []);
  return {
    critical: risks.filter((risk) => risk.level === 'critical' && risk.status !== 'mitigated' && riskAcceptanceState(risk, today) !== 'accepted').length,
    overdue: measures.filter(({ plan }) => isOpenMeasure(plan) && measureDueFilter(plan.dueDate, today, today) === 'overdue').length,
    verified: measures.filter(({ verification }) => verification === 'verified').length,
    applicable: measures.filter(({ verification }) => verification !== 'not-applicable').length,
    expiring: risks.filter((risk) => {
      const expiry = readRiskPlanning(risk).acceptanceExpiresOn;
      return expiry !== null && expiry >= today && expiry <= until;
    }).length,
    docsReady, hasSbom,
  };
}

export function totalPortfolioIndicators(rows: readonly PortfolioIndicators[]) {
  return rows.reduce((total, row) => ({
    critical: total.critical + row.critical, overdue: total.overdue + row.overdue,
    verified: total.verified + row.verified, applicable: total.applicable + row.applicable,
    expiring: total.expiring + row.expiring, docsReady: total.docsReady + Number(row.docsReady),
    hasSbom: total.hasSbom + Number(row.hasSbom),
  }), { critical: 0, overdue: 0, verified: 0, applicable: 0, expiring: 0, docsReady: 0, hasSbom: 0 });
}

export const portfolioSupportPeriods = ['ended', 'endingSoon', 'longer', 'unknown'] as const;
export type PortfolioSupportPeriod = typeof portfolioSupportPeriods[number];

export function portfolioSupportPeriod(days: number | null): PortfolioSupportPeriod {
  if (days === null) return 'unknown';
  if (days < 0) return 'ended';
  return days <= 180 ? 'endingSoon' : 'longer';
}

export function groupPortfolio<Key extends string | null, Row extends { indicators: PortfolioIndicators | null }>(
  rows: readonly Row[], keyFor: (row: Row) => Key,
) {
  const groups = new Map<Key, Row[]>();
  for (const row of rows) {
    const key = keyFor(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([key, group]) => {
    const indicators = group.flatMap(({ indicators }) => indicators ? [indicators] : []);
    return { key, products: group.length, active: indicators.length, totals: totalPortfolioIndicators(indicators) };
  });
}

export type PortfolioSnapshotRow = PortfolioIndicators & { projectId: string; day: string };

export function portfolioHistory(snapshots: PortfolioSnapshotRow[], projectIds: ReadonlySet<string>) {
  const days = new Map<string, Map<string, PortfolioIndicators>>();
  for (const snapshot of snapshots) {
    if (!projectIds.has(snapshot.projectId)) continue;
    const products = days.get(snapshot.day) ?? new Map<string, PortfolioIndicators>();
    products.set(snapshot.projectId, snapshot);
    days.set(snapshot.day, products);
  }
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, products]) => ({
    day, coverage: products.size,
    totals: products.size === projectIds.size ? totalPortfolioIndicators([...products.values()]) : null,
  }));
}
export type GateState = 'pass' | 'fail' | 'unknown';

export interface ProductSummary {
  stationsDone: number;
  stationsTotal: number;
  /** First station that is not done; null when the whole roadmap is done. */
  currentStation: StationId | null;
  gate: GateState;
  /** Untriaged high/critical findings; null without CI/SBOM data. */
  openHigh: number | null;
  art14: { open: number; overdue: number };
  supportDays: number | null;
  assessment: 'none' | 'open' | 'approved' | 'rejected';
}

export function summarizeProduct(input: {
  stations: Station[];
  /** Release gate verdict; null when it is unknown (no CI access or no run yet). */
  gatePass: boolean | null;
  openHigh: number | null;
  incidents: { open: number; overdue: number };
  supportDays: number | null;
  assessment: ProductSummary['assessment'];
}): ProductSummary {
  const done = input.stations.filter((s) => s.status === 'done').length;
  return {
    stationsDone: done,
    stationsTotal: input.stations.length,
    currentStation: input.stations.find((s) => s.status !== 'done')?.id ?? null,
    gate: input.gatePass === null ? 'unknown' : input.gatePass ? 'pass' : 'fail',
    openHigh: input.openHigh,
    art14: input.incidents,
    supportDays: input.supportDays,
    assessment: input.assessment,
  };
}
