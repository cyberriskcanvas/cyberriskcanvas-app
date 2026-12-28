import { expect, it } from 'vitest';
import type { NodeData, SecurityTest } from '@/types';
import type { LibraryComponentSnapshot } from '../componentLibrary';
import { applyLibraryRequirementUpdates, planLibraryRequirementUpdates } from '../componentLibraryRequirementUpdates';
import { readSecurityRequirements, type ProductSecurityRequirement } from '../productSecurityRequirements';

const target = { diagramId: 'diagram', componentId: 'copy' };
const pin = { entryId: 'library', version: 1, name: 'Controller', requirementTests: { test: 'copied-test' } };
const scope = { ...pin, templateId: 'template', components: [target, { diagramId: 'another-diagram', componentId: 'other-copy' }] };
const requirement: ProductSecurityRequirement = {
  id: 'SR', number: 7, revision: 1, owner: 'Sam', ownerUserId: 'sam', implementationStatus: 'implemented', archived: false,
  title: 'Locally chosen title', rationale: 'Original rationale', acceptanceCriteria: 'Original criteria', verificationMethod: '', references: '',
  librarySource: scope, evidenceIds: ['evidence'], testLinks: [{ ...target, testId: 'copied-test' }],
};
const test: SecurityTest = {
  id: 'test', title: 'Validate requests', targetComponent: 'Controller', precondition: '', testSteps: ['Submit request'],
  expectedResult: 'Accepted', source: 'manual', status: 'untested',
};
const local: NodeData = { label: 'Copy', securityTests: [{ ...test, id: 'copied-test', ciSource: 'sast' }] };
function snapshot(title: string, rationale: string, options: { tests?: boolean; removed?: boolean } = {}): LibraryComponentSnapshot {
  return { nodeType: 'hardware', data: { label: 'Controller', ...(options.tests && { securityTests: [{ ...test, expectedResult: 'Rejected' }] }) },
    requirements: options.removed ? [] : [{
      id: 'template', title, rationale, acceptanceCriteria: 'Original criteria', verificationMethod: '', references: '',
      testIds: options.tests ? ['test'] : [],
    }] };
}

it('reconciles library fields independently and retains local text, identity, test links and evidence', () => {
  const first = snapshot('Original title', 'Original rationale', { tests: true });
  const second = snapshot('New title', 'Updated rationale', { tests: true });
  const plan = planLibraryRequirementUpdates([requirement], target, pin, local, new Map([[1, first], [2, second]]), 2);
  expect(plan[0]).toMatchObject({ uses: 2, fields: [
    { field: 'title', safe: false }, { field: 'rationale', safe: true },
  ] });
  const applied = applyLibraryRequirementUpdates([requirement], plan, new Set(['SR']), 2);
  expect(applied).toMatchObject({ fields: 1, requirements: [{ ...requirement, rationale: 'Updated rationale', revision: 2,
    librarySource: { ...scope, textVersions: { rationale: 2 } } }] });
  const [stored] = readSecurityRequirements(applied.requirements);
  const third = snapshot('Third title', 'Third rationale', { tests: true });
  const next = planLibraryRequirementUpdates([stored], target, pin, local, new Map([[1, first], [2, second], [3, third]]), 3);
  expect(next[0].fields).toMatchObject([
    { field: 'title', safe: false, baseVersion: 1 }, { field: 'rationale', safe: true, baseVersion: 2 },
  ]);
});

it('flags removed templates and changes to references or CI test definitions for manual review', () => {
  const first = snapshot('Original title', 'Original rationale', { tests: true });
  first.data.securityTests![0] = test;
  const second = snapshot('Original title', 'Original rationale', { tests: true });
  const third = snapshot('Original title', 'Original rationale');
  expect(planLibraryRequirementUpdates([requirement], target, pin, local, new Map([[1, first], [2, second]]), 2)[0].issues)
    .toEqual(['ci-test']);
  expect(planLibraryRequirementUpdates([requirement], target, pin, local, new Map([[1, first], [2, third]]), 2)[0].issues)
    .toEqual(['test-links', 'ci-test']);
  expect(planLibraryRequirementUpdates([requirement], target, pin, local, new Map([[1, first], [2, snapshot('', '', { removed: true })]]), 2)[0].issues)
    .toEqual(['removed']);
});
