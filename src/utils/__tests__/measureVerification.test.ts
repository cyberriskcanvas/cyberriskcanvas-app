import { describe, expect, it } from 'vitest';
import type { DiagramNode, Measure, SecurityTest } from '@/types';
import { getMeasureVerification, parseLinkedIds, preserveTraceabilityState } from '../measureVerification';
import { parseSecurityTests, securityTestsRevision } from '../securityTestEdits';

const test: SecurityTest = {
  id: 'mfa-test', title: 'Verify MFA', targetComponent: 'Gateway', precondition: '',
  testSteps: ['Validate the configured policy'], expectedResult: 'Verified', source: 'manual', status: 'passed',
};
const measure: Measure = { id: 'mfa', title: 'Enable MFA', status: 'mitigated', securityTestIds: [test.id] };

describe('measure verification', () => {
  it('requires an implemented measure and passed tests', () => {
    expect(getMeasureVerification(measure, [test]).status).toBe('verified');
    expect(getMeasureVerification({ ...measure, status: 'open' }, [test]).status).toBe('pending');
    expect(getMeasureVerification(measure, [{ ...test, status: 'untested' }]).status).toBe('pending');
  });

  it('handles existing measures, accepted risks and stale links', () => {
    expect(getMeasureVerification({ ...measure, securityTestIds: undefined }, [test]).status).toBe('unlinked');
    expect(getMeasureVerification({ ...measure, riskAccepted: true }, [test])).toEqual({ status: 'not-applicable', tests: [] });
    expect(getMeasureVerification(measure, []).status).toBe('missing');
  });

  it('uses the evaluated CI runs instead of a stored manual verdict', () => {
    const ciTest = { ...test, ciSource: 'sast' as const };
    expect(getMeasureVerification(measure, [ciTest]).status).toBe('pending');
    expect(getMeasureVerification(measure, [ciTest], [{ source: 'sast', result: 'ok' }]).status).toBe('verified');
    expect(getMeasureVerification(measure, [ciTest], [
      { source: 'sast', result: 'ok' }, { source: 'sast', result: 'findings' },
    ]).status).toBe('failed');
  });

  it('normalizes duplicate selections and rejects invalid identifiers', () => {
    expect(parseLinkedIds(['two', 'one', 'two'])).toEqual(['one', 'two']);
    expect(parseLinkedIds(['one', 42])).toBeNull();
  });

  it('keeps test results and links when a stale canvas autosave changes geometry and measure details', () => {
    const previous: DiagramNode = {
      id: 'api', type: 'software', position: { x: 0, y: 0 },
      data: {
        label: 'Gateway', measures: [{ ...measure, securityRequirementIds: ['requirement-1'] }],
        securityTests: [test], sbomComponentKeys: ['pkg:npm/demo@1.0.0'],
      },
    };
    const incoming: DiagramNode = {
      ...previous, position: { x: 30, y: 0 },
      data: {
        ...previous.data,
        measures: [{ ...measure, owner: 'New owner', securityTestIds: [] }],
        securityTests: [{ ...test, status: 'untested' }],
        sbomComponentKeys: [],
      },
    };
    expect(preserveTraceabilityState([incoming], [previous])[0]).toMatchObject({
      position: { x: 30, y: 0 },
      data: {
        measures: [{ owner: 'New owner', securityTestIds: [test.id], securityRequirementIds: ['requirement-1'] }],
        securityTests: [test], sbomComponentKeys: ['pkg:npm/demo@1.0.0'],
      },
    });
  });
});

describe('security test edits', () => {
  it('uses a stable revision after a JSON round trip', () => {
    const reordered = JSON.parse(JSON.stringify({ ciSource: 'sast', ...test }));
    expect(securityTestsRevision([reordered])).toBe(securityTestsRevision([{ ...test, ciSource: 'sast' }]));
  });

  it('rejects duplicated IDs, invalid statuses and unexpected CI sources', () => {
    expect(parseSecurityTests([test, test])).toBeNull();
    expect(parseSecurityTests([{ ...test, status: 'unknown' }])).toBeNull();
    expect(parseSecurityTests([{ ...test, ciSource: 'unknown' }])).toBeNull();
    expect(parseSecurityTests([test])).toEqual([test]);
  });
});
