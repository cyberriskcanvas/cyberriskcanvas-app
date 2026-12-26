import { describe, expect, it } from 'vitest';
import type { Measure, SecurityTest } from '@/types';
import { isIndependentMeasureReviewer, measureReviewStatus, parseMeasureReviewDecision } from '@/utils/measureReview';
import { getMeasureVerification } from '@/utils/measureVerification';
import { measureReviewBasis } from '../measureReviews';

const measure: Measure = { id: 'm', title: 'Review access rules', status: 'mitigated', owner: 'Alex', ownerUserId: 'owner' };
const test: SecurityTest = {
  id: 't', title: 'Anonymous access check', status: 'passed', source: 'manual', targetComponent: 'api',
  precondition: 'Test account', testSteps: ['Attempt unauthenticated access'], expectedResult: 'Access denied',
};

function basis(current: Measure, tests: SecurityTest[] = []) {
  const verification = getMeasureVerification(current, tests);
  return measureReviewBasis(current, tests, verification.status, verification.tests, []);
}

describe('measure approvals', () => {
  it('requires implemented work with passed linked tests or a manual proof when there are no tests', () => {
    expect(basis(measure).ready).toBe(false);
    expect(basis({ ...measure, evidenceLink: 'https://example.test/evidence' }).ready).toBe(true);
    expect(basis({ ...measure, evidenceLink: 'file:///local/evidence' })).toMatchObject({ ready: false, evidenceLink: null });
    const linked = { ...measure, securityTestIds: ['t'], evidenceLink: 'https://example.test/evidence' };
    expect(basis(linked, [test]).ready).toBe(true);
    expect(basis(linked, [{ ...test, status: 'failed' }]).ready).toBe(false);
    expect(basis({ ...linked, riskAccepted: true }, [test]).ready).toBe(false);
    expect(basis({ ...linked, status: 'in-progress' }, [test]).ready).toBe(false);
  });

  it('identifies changed content, proof and test definitions independently of cosmetic ordering and deadlines', () => {
    const second = { ...test, id: 't2' };
    const linked = { ...measure, securityTestIds: ['t', 't2'] };
    const original = basis(linked, [test, second]).basis;
    expect(basis({ ...linked, dueDate: '2028-01-01', securityTestIds: ['t2', 't'] }, [second, test]).basis).toBe(original);
    expect(basis({ ...linked, description: 'Different scope' }, [test, second]).basis).not.toBe(original);
    expect(basis({ ...linked, evidenceLink: 'https://example.test/new-proof' }, [test, second]).basis).not.toBe(original);
    expect(basis(linked, [{ ...test, status: 'failed' }, second]).basis).not.toBe(original);
    expect(basis(linked, [{ ...test, expectedResult: 'New expected behavior' }, second]).basis).not.toBe(original);
    expect(measureReviewStatus({ basis: original, decision: 'approved' }, original)).toBe('approved');
    expect(measureReviewStatus({ basis: original, decision: 'approved' }, basis(measure).basis)).toBe('stale');
  });

  it('requires a return reason and a reviewer distinct from the requester, assignee and deputy', () => {
    expect(parseMeasureReviewDecision('changes-requested', '  ')).toBeNull();
    expect(parseMeasureReviewDecision('changes-requested', '  Add evidence. ')).toEqual({ decision: 'changes-requested', note: 'Add evidence.' });
    expect(parseMeasureReviewDecision('approved', '')).toEqual({ decision: 'approved', note: null });
    for (const actor of ['author', 'owner', 'deputy']) {
      expect(isIndependentMeasureReviewer(actor, 'author', 'owner', 'deputy')).toBe(false);
    }
    expect(isIndependentMeasureReviewer('lead', 'author', 'owner', 'deputy')).toBe(true);
  });
});
