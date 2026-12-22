import type { NodeData } from '@/types';
import { parseLinkedIds } from './measureVerification';
import { nextRequirementNumber, parseRequirementDraft, type ProductSecurityRequirement, type RequirementLibraryComponent,
  type RequirementLibrarySource, type SecurityRequirementDraft } from './productSecurityRequirements';
import { parseRequirementTestLinks, type RequirementTestLink } from './requirementVerification';

type PortableFields = Pick<SecurityRequirementDraft, 'title' | 'rationale' | 'acceptanceCriteria' | 'references' | 'verificationMethod'>;
export type LibraryRequirement = PortableFields & { id: string; testIds: string[] };
type LibraryPin = Pick<NonNullable<NodeData['componentLibrary']>, 'entryId' | 'version' | 'name'>;

function portableFields({ title, rationale, acceptanceCriteria, references, verificationMethod }:
  Omit<PortableFields, 'verificationMethod'> & Partial<Pick<PortableFields, 'verificationMethod'>>): PortableFields {
  return { title, rationale, acceptanceCriteria, references, verificationMethod: verificationMethod ?? '' };
}

const sameComponent = (first: RequirementLibraryComponent, second: RequirementLibraryComponent) =>
  first.diagramId === second.diagramId && first.componentId === second.componentId;

export function captureLibraryRequirements(data: NodeData, context: RequirementLibraryComponent, catalogue: ProductSecurityRequirement[],
  measureIds: Set<string>, testIds: Set<string>): LibraryRequirement[] {
  const linked = new Set([...(data.risks ?? []), ...(data.measures ?? []).filter(({ id }) => measureIds.has(id))]
    .flatMap(({ securityRequirementIds }) => securityRequirementIds ?? []));
  return catalogue.flatMap((requirement) => {
    if (requirement.archived) return [];
    const tests = (requirement.testLinks ?? []).filter((link) => sameComponent(link, context) && testIds.has(link.testId)).map(({ testId }) => testId);
    if (!linked.has(requirement.id) && !tests.length && !requirement.librarySource?.components.some((component) => sameComponent(component, context))) return [];
    return [{ ...portableFields(requirement), id: requirement.id, testIds: tests }];
  });
}

export function readLibraryRequirements(value: unknown): LibraryRequirement[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || item.id.length > 200 || item.id.includes('\0') || ids.has(item.id)) return [];
    const fields = portableFields(item);
    const parsed = parseRequirementDraft({ ...fields, archived: false });
    const testIds = parseLinkedIds(item.testIds);
    if (!parsed || !testIds) return [];
    ids.add(item.id);
    return [{ ...portableFields(parsed), id: item.id, testIds }];
  });
}

export function matchesLibraryRequirement(source: RequirementLibrarySource | undefined, pin: LibraryPin, templateId: string) {
  return source?.entryId === pin.entryId && source.version === pin.version && source.templateId === templateId;
}

export function requirementHasComponent(source: RequirementLibrarySource | undefined, target: RequirementLibraryComponent) {
  return source?.components.some((component) => sameComponent(component, target)) ?? false;
}

export function applyLibraryRequirements(requirements: ProductSecurityRequirement[], templates: LibraryRequirement[], pin: LibraryPin,
  target: RequirementLibraryComponent, testMap: ReadonlyMap<string, string>, availableTests: ReadonlySet<string>, nextId: () => string) {
  const updated = [...requirements];
  let number = nextRequirementNumber(requirements);
  let attached = 0;
  for (const template of templates) {
    const index = updated.findIndex(({ librarySource }) => matchesLibraryRequirement(librarySource, pin, template.id));
    const existing = updated[index];
    if (existing?.archived || requirementHasComponent(existing?.librarySource, target)) continue;
    const newLinks = template.testIds.flatMap((id): RequirementTestLink[] => {
      const testId = testMap.get(id);
      return testId && availableTests.has(testId) ? [{ ...target, testId }] : [];
    });
    const testLinks = parseRequirementTestLinks([...(existing?.testLinks ?? []), ...newLinks]);
    if (!testLinks) return null;
    if (existing?.librarySource) {
      updated[index] = { ...existing, revision: existing.revision + 1, testLinks,
        librarySource: { ...existing.librarySource, components: [...existing.librarySource.components, target] } };
    } else {
      updated.push({ ...portableFields(template), id: nextId(), number: number++, revision: 1, archived: false,
        owner: '', ownerUserId: null, implementationStatus: 'open', testLinks,
        librarySource: { entryId: pin.entryId, version: pin.version, name: pin.name, templateId: template.id, components: [target] } });
    }
    attached++;
  }
  return { requirements: updated, attached };
}
