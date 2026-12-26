import { describe, expect, it } from 'vitest';
import { assessmentRowKey, defaultAssessmentFilters, groupRiskAssessmentRows, riskAssessmentRows, type AssessmentRow } from '../riskAssessmentTable';

const gateway: AssessmentRow = {
  id: 'risk', componentId: 'gateway', componentLabel: 'Gateway 10', cells: ['Review console', 'High'],
  level: 'high', score: 15, status: ['open', 'Open'],
};
const plc: AssessmentRow = {
  id: 'risk', componentId: 'plc', componentLabel: 'Gateway 2', cells: ['Inspect configuration', 'Low'],
  level: 'low', score: 4, status: ['risk-accepted', 'Accepted'],
};
const rows = [gateway, plc];

describe('risk assessment table', () => {
  it('combines facets and search and retains only the exact editing row when it is outside the filters', () => {
    const filters = { ...defaultAssessmentFilters, component: 'plc', status: 'risk-accepted', level: 'low' };
    expect(riskAssessmentRows(rows, filters, 'configuration', null, 'en')).toEqual([plc]);
    expect(riskAssessmentRows(rows, { ...filters, status: 'open' }, '', null, 'en')).toEqual([]);
    expect(riskAssessmentRows(rows, filters, 'configuration', assessmentRowKey(gateway), 'en')).toEqual(rows);
  });

  it('sorts numerically by component or risk without changing the source order', () => {
    expect(riskAssessmentRows(rows, { ...defaultAssessmentFilters, sort: 'component' }, '', null, 'en')).toEqual([plc, gateway]);
    expect(riskAssessmentRows(rows, { ...defaultAssessmentFilters, sort: 'risk-low' }, '', null, 'en')).toEqual([plc, gateway]);
    expect(rows).toEqual([gateway, plc]);
  });

  it('allows selecting measures without an owner', () => {
    const assigned = { ...gateway, owner: ['"Nina"', 'Nina'] as const };
    const unassigned = { ...plc, owner: ['""', 'Unassigned'] as const };
    expect(riskAssessmentRows([assigned, unassigned], { ...defaultAssessmentFilters, owner: '""' }, '', null, 'en'))
      .toEqual([unassigned]);
  });

  it('groups matching rows by stable facet keys and keeps their selected order within each group', () => {
    const first = { ...gateway, owner: ['user-a', 'Alex'] as const };
    const second = { ...plc, owner: ['user-b', 'Alex'] as const };
    const third = { ...gateway, id: 'other', cells: ['Review portal'], owner: first.owner };
    const excluded = { ...plc, id: 'excluded', cells: ['Unrelated'] };
    const selected = riskAssessmentRows([first, second, third, excluded], defaultAssessmentFilters, '', null, 'en');
    const levels = { negligible: 'Negligible', low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
    expect(groupRiskAssessmentRows(selected, 'owner', levels, 'Unassigned')).toEqual([
      { label: 'Alex', rows: [first, third] },
      { label: 'Alex', rows: [second] },
      { label: 'Unassigned', rows: [excluded] },
    ]);
    const filtered = riskAssessmentRows(selected, defaultAssessmentFilters, 'review', null, 'en');
    expect(groupRiskAssessmentRows(filtered, 'level', levels, 'Unassigned')).toEqual([
      { label: 'High', rows: [first, third] },
    ]);
  });
});
