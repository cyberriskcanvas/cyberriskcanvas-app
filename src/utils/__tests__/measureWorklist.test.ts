import { describe, expect, it } from 'vitest';
import type { Measure, SecurityTest } from '@/types';
import { isMyPendingMeasure } from '../measurePlanning';
import { collectMeasureEntries, hasLinkedCiTests, measureWorkItems } from '../measureWorklist';

const ciTest = { id: 'sast', ciSource: 'sast', status: 'passed' } as SecurityTest;
const manualTest = { id: 'review', status: 'passed' } as SecurityTest;
const measure: Measure = { id: 'measure', title: 'Review evidence', status: 'mitigated', owner: 'Alex', ownerUserId: 'alex' };
const diagram = (id: string, measures: Measure[], type = 'software') => ({
  id, name: id, nodes: [{ id: 'api', type, data: { label: 'API', measures, securityTests: [ciTest, manualTest] } }],
});

describe('measure worklists', () => {
  it('finds assignments in all diagrams by account, including duplicate local measure IDs', () => {
    const entries = collectMeasureEntries([
      diagram('first', [measure, { ...measure, ownerUserId: 'other-alex' }]),
      diagram('second', [{ ...measure, status: 'in-progress' }, { ...measure, ownerUserId: undefined }]),
      diagram('note', [measure], 'note'),
    ], 'alex');
    expect(entries.map(({ location }) => location.diagramId)).toEqual(['first', 'second']);
    expect(measureWorkItems(entries, []).map(({ measureId }) => measureId)).toEqual(['measure', 'measure']);
  });

  it('keeps implementation and outstanding verification work and uses only linked CI tests', () => {
    const entries = collectMeasureEntries([diagram('first', [
      { ...measure, title: 'Pipeline', securityTestIds: ['sast'] },
      { ...measure, title: 'Manual', securityTestIds: ['review'] },
      { ...measure, title: 'Accepted', riskAccepted: true },
      { ...measure, title: 'Open', status: 'open' },
    ])], 'alex');
    expect(hasLinkedCiTests(entries)).toBe(true);
    expect(hasLinkedCiTests(entries.slice(1))).toBe(false);
    const pending = (result: string) => measureWorkItems(entries, [{ source: 'sast', result }])
      .filter((item) => isMyPendingMeasure(item, 'alex')).map(({ title }) => title);
    expect(pending('findings')).toEqual(['Pipeline', 'Open']);
    expect(pending('ok')).toEqual(['Open']);
  });
});
