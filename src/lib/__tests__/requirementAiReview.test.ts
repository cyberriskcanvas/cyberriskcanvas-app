import { readAiReviewDecision } from '../aiSuggestions';
import { describe, expect, it } from 'vitest';
import { buildRequirementReviewContext, readRequirementReviewPoint, requirementReviewSources } from '../requirementAiReview';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';

describe('requirement review input and provenance', () => {
  const validLink = { diagramId: 'diagram', componentId: 'component', testId: 'test-a' };
  const entry: ProductSecurityRequirement = {
    id: 'requirement', number: 1, revision: 3, title: 'Review access', acceptanceCriteria: 'Record all privileged changes',
    rationale: '', verificationMethod: 'Review test result', references: 'Internal only', archived: false,
    ownerUserId: 'operator-id', owner: 'operator', implementationStatus: 'implemented',
    testLinks: [{ ...validLink, testId: 'test-b' }, validLink], evidenceIds: ['evidence-id'],
  };
  it('uses stable references and only includes linked tests and attachment availability', () => {
    const test = { ...validLink, diagramName: 'Private diagram', componentLabel: 'Private component', title: 'Audit test', status: 'failed' as const };
    const { facts, identifiers } = buildRequirementReviewContext(entry, [test, { ...test, testId: 'unlinked', title: 'Unlinked test' }], new Set(['evidence-id']));
    expect(facts.tests).toEqual([{ ref: 'T1', title: 'Audit test', status: 'failed' }, { ref: 'T2', title: '', status: 'missing' }]);
    expect(facts.evidence).toEqual([{ ref: 'E1', available: true }]);
    expect(requirementReviewSources(facts)).toEqual(['R', 'T1', 'T2', 'E1']);
    expect(JSON.stringify(facts)).not.toMatch(/evidence-id|operator|Private|Internal only|Unlinked/);
    expect(identifiers.revision).toBe(3);
  });

  it('rejects invented or missing references and records explicit review comments', () => {
    const point = { area: 'testCoverage', observation: 'Tests are incomplete.', nextStep: 'Check the test.', sources: ['T1'] };
    const allowed = new Set(['R', 'T1']);
    expect(readRequirementReviewPoint(point, allowed)).toEqual(point);
    expect(readRequirementReviewPoint({ ...point, sources: ['T1', 'E9'] }, allowed)).toBeNull();
    expect(readRequirementReviewPoint({ ...point, sources: [] }, allowed)).toBeNull();
    expect(readAiReviewDecision('accepted', '  Discuss at review  ')).toEqual({
      decision: 'accepted', decisionNote: 'Discuss at review',
    });
    expect(readAiReviewDecision('dismissed', '')).toBeNull();
  });
});
