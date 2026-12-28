import type { NodeData } from '@/types';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { asRecord, promptText } from './aiSuggestions';

export const testDraftLimits = { title: 180, precondition: 500, steps: 10, step: 400, expectedResult: 1000 } as const;

export function readSecurityTestDraft(raw: unknown) {
  const item = asRecord(raw);
  if (!item || !Array.isArray(item.testSteps) || !item.testSteps.length || item.testSteps.length > testDraftLimits.steps) return null;
  const text = (value: unknown, limit: number) =>
    typeof value === 'string' && !value.includes('\0') && value.trim().length <= limit ? value.trim() : null;
  const title = text(item.title, testDraftLimits.title);
  const precondition = text(item.precondition, testDraftLimits.precondition);
  const expectedResult = text(item.expectedResult, testDraftLimits.expectedResult);
  const testSteps = item.testSteps.map((step: unknown) => text(step, testDraftLimits.step));
  if (!title || precondition === null || !expectedResult || testSteps.some((step) => !step)) return null;
  return { title, precondition, testSteps: testSteps.filter((step): step is string => !!step), expectedResult };
}

export type SecurityTestDraft = NonNullable<ReturnType<typeof readSecurityTestDraft>>;

export function securityTestDraftContext(requirement: ProductSecurityRequirement, component: NodeData, nodeType: string) {
  return {
    revision: requirement.revision,
    facts: {
      requirement: { title: requirement.title, acceptanceCriteria: requirement.acceptanceCriteria, verificationMethod: requirement.verificationMethod },
      component: { label: promptText(component.label), type: nodeType, componentType: promptText(component.componentType) },
    },
  };
}
