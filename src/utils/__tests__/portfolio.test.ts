import { describe, expect, it } from 'vitest';
import { groupPortfolio, portfolioHistory, portfolioIndicators, portfolioSupportPeriod, summarizeProduct, totalPortfolioIndicators } from '../portfolio';
import type { Station, StationId } from '../deriveJourney';
import { normalizeProductFamily, productFamilyKey } from '../productFamily';

const st = (id: StationId, status: Station['status']): Station => ({ id, status, checks: [], next: [] });
const base = { openHigh: 0, incidents: { open: 0, overdue: 0 }, supportDays: 400, assessment: 'none' as const };

describe('summarizeProduct', () => {
  it('counts done stations and names the first unfinished one', () => {
    const s = summarizeProduct({ ...base, gatePass: true, stations: [st('classify', 'done'), st('risk', 'done'), st('requirements', 'progress'), st('secdev', 'open')] });
    expect(s).toMatchObject({ stationsDone: 2, stationsTotal: 4, currentStation: 'requirements', gate: 'pass' });
  });
  it('has no current station when everything is done', () => {
    expect(summarizeProduct({ ...base, gatePass: true, stations: [st('classify', 'done')] }).currentStation).toBeNull();
  });
  it('maps the gate: fail, pass, unknown without CI', () => {
    const stations = [st('classify', 'open')];
    expect(summarizeProduct({ ...base, stations, gatePass: false }).gate).toBe('fail');
    expect(summarizeProduct({ ...base, stations, gatePass: null }).gate).toBe('unknown');
  });
  it('passes Art. 14, support and findings through', () => {
    const s = summarizeProduct({ ...base, stations: [], gatePass: null, openHigh: null, incidents: { open: 2, overdue: 1 }, supportDays: -3 });
    expect(s).toMatchObject({ openHigh: null, art14: { open: 2, overdue: 1 }, supportDays: -3 });
  });
});

it('keeps partial days explicit and compares the same selection across dates', () => {
  const indicators = { critical: 2, overdue: 3, verified: 1, applicable: 4, expiring: 0, docsReady: true, hasSbom: false };
  const rows = [
    { ...indicators, projectId: 'a', day: '2026-01-03' },
    { ...indicators, projectId: 'b', day: '2026-01-03' },
    { ...indicators, projectId: 'a', day: '2026-01-01' },
    { ...indicators, projectId: 'outside', day: '2026-01-02' },
  ];
  expect(portfolioHistory(rows, new Set(['a', 'b']))).toEqual([
    { day: '2026-01-03', coverage: 2, totals: totalPortfolioIndicators([indicators, indicators]) },
    { day: '2026-01-01', coverage: 1, totals: null },
  ]);
  expect(portfolioHistory(rows, new Set(['a']))[1]).toMatchObject({ day: '2026-01-01', totals: { critical: 2 } });
});

it('groups products by support end and counts security figures only for working versions', () => {
  const indicators = { critical: 2, overdue: 3, verified: 1, applicable: 4, expiring: 0, docsReady: true, hasSbom: false };
  const rows = [
    { days: -1, indicators },
    { days: 0, indicators: null },
    { days: 180, indicators },
    { days: 181, indicators },
    { days: null, indicators: null },
  ];
  expect(groupPortfolio(rows, ({ days }) => portfolioSupportPeriod(days))).toMatchObject([
    { key: 'ended', products: 1, active: 1 },
    { key: 'endingSoon', products: 2, active: 1, totals: { critical: 2, docsReady: 1 } },
    { key: 'longer', products: 1, active: 1 },
    { key: 'unknown', products: 1, active: 0 },
  ]);
});

it('groups family names across capitalization, whitespace and equivalent Unicode spellings', () => {
  const rows = ['  Étage  1 ', 'e\u0301TAGE 1', '   '].map((name) => ({
    productFamily: normalizeProductFamily(name), indicators: null,
  }));
  expect(rows[0].productFamily).toBe('Étage 1');
  expect(groupPortfolio(rows, ({ productFamily }) => productFamilyKey(productFamily))).toMatchObject([
    { key: 'étage 1', products: 2 },
    { key: null, products: 1 },
  ]);
});

it('counts all working diagrams and distinguishes current acceptance, expired acceptance and verification', () => {
  const diagram = (id: string, data: unknown) => ({ id, name: id, nodes: [{ id, type: 'software', data }] });
  const today = '2026-01-01';
  const metrics = portfolioIndicators([
    diagram('first', { risks: [{ level: 'critical', status: 'open', acceptedBy: 'Owner', acceptanceExpiresOn: '2026-01-31' }],
      measures: [{ id: 'm', status: 'mitigated', dueDate: '2025-12-01', securityTestIds: ['t'] },
        { id: 'acceptance', status: 'risk-accepted' }], securityTests: [{ id: 't', status: 'passed' }] }),
    diagram('second', { risks: [{ level: 'critical', status: 'open', acceptedBy: 'Owner', acceptanceExpiresOn: '2025-12-31' },
      { level: 'critical', status: 'mitigated' }, { level: 'high', acceptedBy: 'Owner', acceptanceExpiresOn: '2026-02-01' }],
    measures: [{ id: 'overdue', status: 'in-progress', dueDate: '2025-12-31' }, { id: 'today', status: 'open', dueDate: today }] }),
  ], null, today, true, false);
  expect(metrics).toEqual({ critical: 1, overdue: 1, verified: 1, applicable: 3, expiring: 1, docsReady: true, hasSbom: false });
  expect(totalPortfolioIndicators([metrics, { ...metrics, verified: 0, applicable: 1, hasSbom: true }]))
    .toMatchObject({ verified: 1, applicable: 4, docsReady: 2, hasSbom: 1 });
});
