import { describe, expect, it } from 'vitest';
import type { Measure, SecurityTest } from '@/types';
import { isMyPendingMeasure } from '../measurePlanning';
import { collectMeasureEntries, hasLinkedCiTests, measureWorkItems } from '../measureWorklist';
import { readFrozenCiTestRuns } from '@/lib/ciTestStatus';

const ciTest = { id: 'sast', ciSource: 'sast', status: 'passed' } as SecurityTest;
const manualTest = { id: 'review', status: 'passed' } as SecurityTest;
const measure: Measure = { id: 'measure', title: 'Review evidence', status: 'mitigated', owner: 'Alex', ownerUserId: 'alex' };
const diagram = (id: string, measures: Measure[], type = 'software') => ({
  id, name: id, nodes: [{ id: 'api', type, data: { label: 'API', measures, securityTests: [ciTest, manualTest] } }],
});

describe('measure worklists', () => {
  it('distinguishes releases without captured CI evidence from captured empty CI results', () => {
    const entries = collectMeasureEntries([diagram('release', [
      { ...measure, securityTestIds: ['sast'] },
      { ...measure, securityTestIds: ['review'] },
      { ...measure, riskAccepted: true, securityTestIds: ['sast'] },
    ])]);
    const verification = (captured: unknown) =>
      measureWorkItems(entries, readFrozenCiTestRuns(captured)).map(({ verification }) => verification);
    expect(verification(null)).toEqual(['unknown', 'verified', 'not-applicable']);
    expect(verification([])).toEqual(['pending', 'verified', 'not-applicable']);
    expect(verification([{ source: 'sast', result: 'ok' }])).toEqual(['verified', 'verified', 'not-applicable']);
    expect(verification([{ source: 'sast', result: 'findings' }])).toEqual(['failed', 'verified', 'not-applicable']);
  });

  it('retains individual recorded results and stale links when a legacy release has no CI verdict', () => {
    const [item] = measureWorkItems(collectMeasureEntries([diagram('release', [{
      ...measure, securityTestIds: ['sast', 'review', 'deleted', 'sast'],
    }])]), null);
    expect(item.verification).toBe('unknown');
    expect(item.verificationTests).toMatchObject([
      { id: 'sast', ciSource: 'sast', status: 'unknown' },
      { id: 'review', status: 'passed' },
      { id: 'deleted', status: 'missing' },
    ]);
  });

  it('finds assignments in all diagrams by account, including duplicate local measure IDs', () => {
    const entries = collectMeasureEntries([
      diagram('first', [measure, { ...measure, ownerUserId: 'other-alex' }]),
      diagram('second', [{ ...measure, status: 'in-progress' }, { ...measure, ownerUserId: undefined }]),
      diagram('note', [measure], 'note'),
    ], 'alex');
    expect(entries.map(({ location }) => location.diagramId)).toEqual(['first', 'second']);
    expect(measureWorkItems(entries, []).map(({ measureId }) => measureId)).toEqual(['measure', 'measure']);
  });

  it('includes deputies on both boundary days with unfinished implementation or verification', () => {
    const deputy = { userId: 'cover', name: 'Alex', startsOn: '2027-03-10', endsOn: '2027-03-12' };
    const diagrams = [diagram('first', [
      { ...measure, title: 'Awaiting CI', deputy, securityTestIds: ['sast'] },
      { ...measure, title: 'Verified', deputy, securityTestIds: ['review'] },
      { ...measure, title: 'Accepted', deputy, riskAccepted: true },
      { ...measure, title: 'Open', deputy, status: 'open' },
    ])];
    function pending(userId: string, day?: string) {
      const entries = collectMeasureEntries(diagrams, userId, day);
      return measureWorkItems(entries, []).filter((item) => isMyPendingMeasure(item, userId, day)).map(({ title }) => title);
    }
    expect(pending('cover', '2027-03-09')).toEqual([]);
    expect(pending('cover', '2027-03-10')).toEqual(['Awaiting CI', 'Open']);
    expect(pending('cover', '2027-03-12')).toEqual(['Awaiting CI', 'Open']);
    expect(pending('cover', '2027-03-13')).toEqual([]);
    expect(pending('cover')).toEqual([]);
    expect(pending('alex')).toEqual(['Awaiting CI', 'Open']);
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
