import type { NodeData, SecurityTest } from '@/types';
import type { LibraryComponentSnapshot } from './componentLibrary';
import { requirementHasComponent } from './componentLibraryRequirements';
import { libraryRequirementTextFields, type LibraryRequirementTextField, type ProductSecurityRequirement,
  type RequirementLibraryComponent, type RequirementLibrarySource } from './productSecurityRequirements';

type Issue = 'removed' | 'baseline-missing' | 'test-links' | 'test-definition' | 'ci-test';
type FieldChange = { field: LibraryRequirementTextField; baseVersion: number; previous: string; next: string; local: string; safe: boolean };
export type RequirementUpdate = {
  id: string; number: number; title: string; revision: number; uses: number; fields: FieldChange[]; issues: Issue[];
};

export function requirementUpdateVersions(source: RequirementLibrarySource) {
  return [source.version, ...Object.values(source.textVersions ?? {})];
}

function testSpecification(test: SecurityTest | undefined) {
  if (!test) return null;
  const { title, precondition, testSteps, expectedResult, threatId, requirementId } = test;
  return [title, precondition, testSteps, expectedResult, threatId, requirementId];
}

function sameIds(left: string[], right: string[]) {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
}

export function planLibraryRequirementUpdates(
  catalogue: ProductSecurityRequirement[], target: RequirementLibraryComponent,
  pin: NonNullable<NodeData['componentLibrary']>, data: NodeData,
  snapshots: ReadonlyMap<number, LibraryComponentSnapshot>, latest: number,
): RequirementUpdate[] {
  const replacement = snapshots.get(latest);
  if (!replacement) return [];
  const templates = new Map(replacement.requirements?.map((row) => [row.id, row]));
  const nextTests = new Map(replacement.data.securityTests?.map((test) => [test.id, test]));
  const ciTests = new Set((data.securityTests ?? []).filter(({ ciSource }) => ciSource).map(({ id }) => id));
  const result: RequirementUpdate[] = [];
  for (const requirement of catalogue) {
    const { id, number, title, revision, archived, librarySource: source } = requirement;
    if (archived || !source || source.entryId !== pin.entryId || source.version >= latest ||
        !requirementHasComponent(source, target)) continue;
    const update: RequirementUpdate = { id, number, title, revision, uses: source.components.length, fields: [], issues: [] };
    const next = templates.get(source.templateId);
    if (!next) {
      update.issues.push('removed');
      result.push(update);
      continue;
    }
    const original = snapshots.get(source.version);
    const originalTemplate = original?.requirements?.find(({ id }) => id === source.templateId);
    for (const field of libraryRequirementTextFields) {
      const baseVersion = source.textVersions?.[field] ?? source.version;
      if (baseVersion >= latest) continue;
      const previous = snapshots.get(baseVersion)?.requirements?.find(({ id }) => id === source.templateId)?.[field];
      if (previous === undefined) {
        if (!update.issues.includes('baseline-missing')) update.issues.push('baseline-missing');
        continue;
      }
      if (previous === next[field]) continue;
      const local = requirement[field];
      update.fields.push({ field, baseVersion, previous, next: next[field], local, safe: local === previous || local === next[field] });
    }
    if (originalTemplate) {
      if (!sameIds(originalTemplate.testIds, next.testIds)) update.issues.push('test-links');
      const originalTests = new Map(original?.data.securityTests?.map((test) => [test.id, test]));
      const affected = [...new Set([...originalTemplate.testIds, ...next.testIds])].filter((id) =>
        JSON.stringify(testSpecification(originalTests.get(id))) !== JSON.stringify(testSpecification(nextTests.get(id))));
      const localTestIds = new Set(requirement.testLinks?.filter((link) =>
        link.diagramId === target.diagramId && link.componentId === target.componentId).map(({ testId }) => testId));
      if (affected.some((id) => {
        const copy = pin.requirementTests?.[id];
        return copy && localTestIds.has(copy) && ciTests.has(copy);
      })) update.issues.push('ci-test');
      else if (affected.length > 0) update.issues.push('test-definition');
    }
    if (update.fields.length || update.issues.length) result.push(update);
  }
  return result;
}

export function applyLibraryRequirementUpdates(
  catalogue: ProductSecurityRequirement[], updates: RequirementUpdate[], selected: ReadonlySet<string>, latest: number,
) {
  const byId = new Map(updates.filter(({ id }) => selected.has(id)).map((row) => [row.id, row.fields.filter(({ safe }) => safe)]));
  let applied = 0;
  let fields = 0;
  const requirements = catalogue.map((requirement) => {
    const changes = byId.get(requirement.id);
    const source = requirement.librarySource;
    if (!changes?.length || !source) return requirement;
    applied++;
    fields += changes.length;
    return {
      ...requirement, ...Object.fromEntries(changes.map(({ field, next }) => [field, next])), revision: requirement.revision + 1,
      librarySource: { ...source, textVersions: { ...source.textVersions,
        ...Object.fromEntries(changes.map(({ field }) => [field, latest])) } },
    };
  });
  return { requirements, applied, fields };
}
