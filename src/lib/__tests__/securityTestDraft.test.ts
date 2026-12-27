import { describe, expect, it } from 'vitest';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { readSecurityTestDraft, securityTestDraftContext } from '../securityTestDraft';

describe('manual test case drafts', () => {
  it('only accepts editable definition fields with observable steps and an expected result', () => {
    const draft = { title: ' Verify event record ', precondition: '', testSteps: [' Check a synthetic event '], expectedResult: ' Event record visible ' };
    expect(readSecurityTestDraft({ ...draft, status: 'passed', ciSource: 'sast' })).toEqual({
      title: 'Verify event record', precondition: '', testSteps: ['Check a synthetic event'], expectedResult: 'Event record visible',
    });
    expect(readSecurityTestDraft({ ...draft, testSteps: [' '] })).toBeNull();
    expect(readSecurityTestDraft({ ...draft, testSteps: Array(11).fill('Check') })).toBeNull();
    expect(readSecurityTestDraft({ ...draft, expectedResult: 'x'.repeat(1001) })).toBeNull();
  });

  it('uses the saved criterion and omits unrelated catalogue and component data', () => {
    const requirement: ProductSecurityRequirement = {
      id: 'private-id', number: 2, revision: 3, title: 'Record events', rationale: 'Private rationale',
      acceptanceCriteria: 'Each event is recorded.', references: 'Internal URL', archived: false,
      ownerUserId: 'private-owner-id', owner: 'Private person', verificationMethod: 'Review synthetic records',
      implementationStatus: 'open', evidenceIds: ['private-file'],
    };
    const context = securityTestDraftContext(requirement, { label: 'Controller', description: 'Private component description' }, 'hardware');
    expect(context).toEqual({ revision: 3, facts: {
      requirement: { title: 'Record events', acceptanceCriteria: 'Each event is recorded.', verificationMethod: 'Review synthetic records' },
      component: { label: 'Controller', type: 'hardware', componentType: '' },
    } });
    expect(JSON.stringify(context.facts)).not.toMatch(/private|internal/i);
  });
});
