import { describe, expect, it } from 'vitest';
import { assessmentViewStorageKey, assessmentViewStoragePrefix, readAssessmentSavedView } from '../assessmentSavedViews';
import { defaultAssessmentFilters } from '../riskAssessmentTable';

describe('saved risk assessment views', () => {
  it('scopes names by account, diagram and table and treats case variants as the same name', () => {
    const prefix = assessmentViewStoragePrefix('member:1', 'diagram/1', 'risks');
    expect(assessmentViewStorageKey(prefix, ' Prüfen ')).toBe(assessmentViewStorageKey(prefix, 'PRÜFEN'));
    expect(prefix).not.toBe(assessmentViewStoragePrefix('member:2', 'diagram/1', 'risks'));
    expect(prefix).not.toBe(assessmentViewStoragePrefix('member:1', 'diagram/2', 'risks'));
    expect(prefix).not.toBe(assessmentViewStoragePrefix('member:1', 'diagram/1', 'measures'));
  });

  it('restores search, filters, sorting and grouping without depending on localized labels', () => {
    const view = {
      name: 'Hohe Risiken',
      search: 'Gateway West',
      filters: { ...defaultAssessmentFilters, level: 'high', reviewDue: true, sort: 'risk-low', groupBy: 'owner' },
    };
    expect(readAssessmentSavedView(JSON.stringify(view))).toEqual(view);
  });

  it('restores older views without a review filter or grouping', () => {
    const view = { name: 'Risks', search: '', filters: { ...defaultAssessmentFilters, reviewDue: undefined, groupBy: undefined } };
    expect(readAssessmentSavedView(JSON.stringify(view))?.filters).toEqual(defaultAssessmentFilters);
  });

  it('rejects broken storage records and invalid filter values', () => {
    const view = { name: 'Risks', search: '', filters: defaultAssessmentFilters };
    expect(readAssessmentSavedView('{invalid')).toBeNull();
    expect(readAssessmentSavedView(JSON.stringify({ ...view, name: '   ' }))).toBeNull();
    expect(readAssessmentSavedView(JSON.stringify({ ...view, filters: { ...view.filters, sort: 'unknown' } }))).toBeNull();
    expect(readAssessmentSavedView(JSON.stringify({ ...view, filters: { ...view.filters, owner: ['someone'] } }))).toBeNull();
  });
});
