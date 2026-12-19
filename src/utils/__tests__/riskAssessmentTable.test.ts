import { describe, expect, it } from 'vitest';
import { assessmentRowKey, defaultAssessmentFilters, riskAssessmentRows, type AssessmentRow } from '../riskAssessmentTable';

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
});
