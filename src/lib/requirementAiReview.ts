import { promptText, readCitedReviewPoint } from './aiSuggestions';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { requirementTestKey, type RequirementTest } from '@/utils/requirementVerification';

export const requirementReviewAreas = ['criteria', 'testCoverage', 'evidence'] as const;
export type RequirementReviewPoint = {
  area: (typeof requirementReviewAreas)[number];
  observation: string;
  nextStep: string;
  sources: string[];
};

export function buildRequirementReviewContext(
  requirement: ProductSecurityRequirement, tests: RequirementTest[], availableFiles: ReadonlySet<string>,
) {
  const links = [...(requirement.testLinks ?? [])].sort((a, b) => requirementTestKey(a).localeCompare(requirementTestKey(b)));
  const evidenceIds = [...new Set(requirement.evidenceIds ?? [])].sort();
  const byKey = new Map(tests.map((test) => [requirementTestKey(test), test]));
  return {
    identifiers: { revision: requirement.revision, tests: links.map(requirementTestKey), evidence: evidenceIds },
    facts: {
      requirement: {
        title: requirement.title, rationale: requirement.rationale, acceptanceCriteria: requirement.acceptanceCriteria,
        verificationMethod: requirement.verificationMethod,
      },
      tests: links.map((link, index) => {
        const test = byKey.get(requirementTestKey(link));
        return { ref: `T${index + 1}`, title: promptText(test?.title), status: test?.status ?? ('missing' as const) };
      }),
      evidence: evidenceIds.map((id, index) => ({ ref: `E${index + 1}`, available: availableFiles.has(id) })),
    },
  };
}

export function requirementReviewSources(facts: ReturnType<typeof buildRequirementReviewContext>['facts']) {
  return ['R', ...facts.tests.map(({ ref }) => ref), ...facts.evidence.map(({ ref }) => ref)];
}

export function readRequirementReviewPoint(raw: unknown, allowedSources: ReadonlySet<string>): RequirementReviewPoint | null {
  return readCitedReviewPoint(raw, requirementReviewAreas, allowedSources);
}
