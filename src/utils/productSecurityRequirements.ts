import { parseLinkedIds } from './measureVerification';
import { parseRequirementTestLinks, type RequirementTestLink } from './requirementVerification';

export const requirementImplementationStatuses = ['open', 'in-progress', 'implemented'] as const;
export type RequirementImplementationStatus = (typeof requirementImplementationStatuses)[number];

export function readRequirementImplementationStatus(value: unknown): RequirementImplementationStatus | undefined {
  return requirementImplementationStatuses.find((status) => status === value);
}

export interface SecurityRequirementDraft {
  title: string;
  rationale: string;
  acceptanceCriteria: string;
  references: string;
  archived: boolean;
  ownerUserId: string | null;
  verificationMethod: string;
  implementationStatus: RequirementImplementationStatus;
  testLinks?: RequirementTestLink[];
  evidenceIds?: string[];
}

type OptionalRequirementFields = 'ownerUserId' | 'verificationMethod' | 'implementationStatus';
type RequirementInput = Omit<SecurityRequirementDraft, OptionalRequirementFields> &
  Partial<Pick<SecurityRequirementDraft, OptionalRequirementFields>>;

export type RequirementLibraryComponent = { diagramId: string; componentId: string };
export const libraryRequirementTextFields = ['title', 'rationale', 'acceptanceCriteria', 'references', 'verificationMethod'] as const;
export type LibraryRequirementTextField = typeof libraryRequirementTextFields[number];
export type RequirementLibrarySource = {
  entryId: string; version: number; templateId: string; name: string; components: RequirementLibraryComponent[];
  textVersions?: Partial<Record<LibraryRequirementTextField, number>>;
};

export interface ProductSecurityRequirement extends SecurityRequirementDraft {
  id: string;
  number: number;
  revision: number;
  owner: string;
  librarySource?: RequirementLibrarySource;
}

export const requirementLimits = { title: 180, rationale: 2500, acceptanceCriteria: 2500, references: 500, verificationMethod: 1000 } as const;

function readLibrarySource(value: unknown): RequirementLibrarySource | undefined {
  const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('\0');
  if (!value || typeof value !== 'object') return undefined;
  const { entryId, templateId, version, name, components } = value as Record<string, unknown>;
  if (!validId(entryId) || !validId(templateId) || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1 ||
    typeof name !== 'string' || name.length > 120 || !Array.isArray(components)) return undefined;
  const targets = components.flatMap((item) => item && validId(item.diagramId) && validId(item.componentId)
    ? [{ diagramId: item.diagramId, componentId: item.componentId }] : []);
  const versions = (value as { textVersions?: Record<string, unknown> }).textVersions;
  const textVersions = Object.fromEntries(libraryRequirementTextFields.flatMap((field) => {
    const number = versions?.[field];
    return typeof number === 'number' && Number.isInteger(number) && number >= version && number <= 2_147_483_647
      ? [[field, number]] : [];
  }));
  return { entryId, templateId, version, name, components: targets,
    ...(Object.keys(textVersions).length && { textVersions }) };
}

export function parseRequirementDraft(value: unknown): RequirementInput | null {
  if (!value || typeof value !== 'object') return null;
  const { title, rationale, acceptanceCriteria, references, archived, ownerUserId, verificationMethod, implementationStatus, testLinks, evidenceIds } =
    value as Record<string, unknown>;
  if (typeof title !== 'string' || !title.trim() || title.length > requirementLimits.title) return null;
  if (typeof rationale !== 'string' || rationale.length > requirementLimits.rationale) return null;
  if (typeof acceptanceCriteria !== 'string' || !acceptanceCriteria.trim() || acceptanceCriteria.length > requirementLimits.acceptanceCriteria) return null;
  if (typeof references !== 'string' || references.length > requirementLimits.references || typeof archived !== 'boolean') return null;
  if (ownerUserId !== undefined && ownerUserId !== null &&
      (typeof ownerUserId !== 'string' || !ownerUserId.trim() || ownerUserId.length > 200)) return null;
  if (verificationMethod !== undefined &&
      (typeof verificationMethod !== 'string' || verificationMethod.length > requirementLimits.verificationMethod)) return null;
  const status = readRequirementImplementationStatus(implementationStatus);
  if (implementationStatus !== undefined && !status) return null;
  const tests = parseRequirementTestLinks(testLinks);
  const evidence = parseLinkedIds(evidenceIds);
  if ((testLinks !== undefined && !tests) || (evidenceIds !== undefined && !evidence)) return null;
  return {
    title: title.trim(), rationale: rationale.trim(), acceptanceCriteria: acceptanceCriteria.trim(),
    references: references.trim(), archived,
    ...(ownerUserId !== undefined && { ownerUserId }),
    ...(verificationMethod !== undefined && { verificationMethod: verificationMethod.trim() }),
    ...(status !== undefined && { implementationStatus: status }),
    ...(tests && { testLinks: tests }),
    ...(evidence && { evidenceIds: evidence }),
  };
}

export function readSecurityRequirements(value: unknown): ProductSecurityRequirement[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const draft = parseRequirementDraft(entry);
    if (!draft) return [];
    const { id, number, revision, owner } = entry;
    if (typeof id !== 'string' || !Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(revision) || revision < 1) return [];
    const librarySource = readLibrarySource(entry.librarySource);
    return [{
      ...draft, id, number, revision,
      ownerUserId: draft.ownerUserId ?? null,
      owner: draft.ownerUserId && typeof owner === 'string' ? owner : '',
      verificationMethod: draft.verificationMethod ?? '',
      implementationStatus: draft.implementationStatus ?? 'open',
      ...(librarySource && { librarySource }),
    }];
  });
}

export function linkableRequirements(requirements: ProductSecurityRequirement[], existingIds: readonly string[]) {
  const existing = new Set(existingIds);
  return requirements.filter(({ id, archived }) => !archived || existing.has(id));
}

export function risksByRequirement<T extends { securityRequirementIds?: readonly string[] }>(risks: readonly T[]) {
  const result = new Map<string, T[]>();
  for (const risk of risks) {
    for (const id of new Set(risk.securityRequirementIds)) {
      const linked = result.get(id);
      if (linked) linked.push(risk);
      else result.set(id, [risk]);
    }
  }
  return result;
}

export function requirementCode(number: number): string {
  return `SR-${String(number).padStart(3, '0')}`;
}

export function nextRequirementNumber(requirements: ProductSecurityRequirement[]): number {
  return requirements.reduce((max, requirement) => Math.max(max, requirement.number), 0) + 1;
}
