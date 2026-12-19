export interface SecurityRequirementDraft {
  title: string;
  rationale: string;
  acceptanceCriteria: string;
  references: string;
  archived: boolean;
  ownerUserId: string | null;
  verificationMethod: string;
}

type RequirementInput = Omit<SecurityRequirementDraft, 'ownerUserId' | 'verificationMethod'> &
  Partial<Pick<SecurityRequirementDraft, 'ownerUserId' | 'verificationMethod'>>;

export interface ProductSecurityRequirement extends SecurityRequirementDraft {
  id: string;
  number: number;
  revision: number;
  owner: string;
}

export const requirementLimits = { title: 180, rationale: 2500, acceptanceCriteria: 2500, references: 500, verificationMethod: 1000 } as const;

export function parseRequirementDraft(value: unknown): RequirementInput | null {
  if (!value || typeof value !== 'object') return null;
  const { title, rationale, acceptanceCriteria, references, archived, ownerUserId, verificationMethod } = value as Record<string, unknown>;
  if (typeof title !== 'string' || !title.trim() || title.length > requirementLimits.title) return null;
  if (typeof rationale !== 'string' || rationale.length > requirementLimits.rationale) return null;
  if (typeof acceptanceCriteria !== 'string' || !acceptanceCriteria.trim() || acceptanceCriteria.length > requirementLimits.acceptanceCriteria) return null;
  if (typeof references !== 'string' || references.length > requirementLimits.references || typeof archived !== 'boolean') return null;
  if (ownerUserId !== undefined && ownerUserId !== null &&
      (typeof ownerUserId !== 'string' || !ownerUserId.trim() || ownerUserId.length > 200)) return null;
  if (verificationMethod !== undefined &&
      (typeof verificationMethod !== 'string' || verificationMethod.length > requirementLimits.verificationMethod)) return null;
  return {
    title: title.trim(), rationale: rationale.trim(), acceptanceCriteria: acceptanceCriteria.trim(),
    references: references.trim(), archived,
    ...(ownerUserId !== undefined && { ownerUserId }),
    ...(verificationMethod !== undefined && { verificationMethod: verificationMethod.trim() }),
  };
}

export function readSecurityRequirements(value: unknown): ProductSecurityRequirement[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const draft = parseRequirementDraft(entry);
    if (!draft) return [];
    const { id, number, revision, owner } = entry;
    if (typeof id !== 'string' || !Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(revision) || revision < 1) return [];
    return [{
      ...draft, id, number, revision,
      ownerUserId: draft.ownerUserId ?? null,
      owner: draft.ownerUserId && typeof owner === 'string' ? owner : '',
      verificationMethod: draft.verificationMethod ?? '',
    }];
  });
}

export function requirementCode(number: number): string {
  return `SR-${String(number).padStart(3, '0')}`;
}

export function nextRequirementNumber(requirements: ProductSecurityRequirement[]): number {
  return requirements.reduce((max, requirement) => Math.max(max, requirement.number), 0) + 1;
}
