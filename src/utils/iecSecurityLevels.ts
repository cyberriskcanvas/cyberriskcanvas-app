import { iecFoundationalRequirements, type IecFoundationalRequirement } from './iecZoneGaps';
import type { SLLevel } from '@/data/iec62443';
import { parseHttpUrl } from './validation';

export const iecLevels = [1, 2, 3, 4] as const;
export const achievableIecLevels = [0, ...iecLevels] as const;
export const iecLevelRationaleLimit = 2000;
export const iecLevelUrlLimit = 2048;
type IecLevelScopeType = 'zone' | 'conduit';
export type IecAchievedLevel = (typeof achievableIecLevels)[number];
type IecLevelDraft = { target: SLLevel; achieved: IecAchievedLevel | null; evidenceUrl: string | null; rationale: string | null };
type IecLevelRecord = IecLevelDraft & { revision: string; assessorName: string; assessedAt: string; stale: boolean };
export type IecLevelScope = {
  scopeType: IecLevelScopeType;
  scopeId: string;
  label: string;
  suggestedTarget: SLLevel | null;
  rows: { category: IecFoundationalRequirement; basis: string; record: IecLevelRecord | null }[];
};

export function iecCategory(value: unknown) {
  return iecFoundationalRequirements.find((category) => category === value) ?? null;
}

export function iecScopeType(value: unknown): IecLevelScopeType | null {
  return value === 'zone' || value === 'conduit' ? value : null;
}

export function iecLevelKey({ scopeType, scopeId, category }: { scopeType: string; scopeId: string; category: string }) {
  return JSON.stringify([scopeType, scopeId, category]);
}

export function readIecLevelDraft(value: unknown): IecLevelDraft | null {
  if (!value || typeof value !== 'object') return null;
  const { target: rawTarget, achieved: rawAchieved, rationale: rawRationale, evidenceUrl: rawUrl } = value as Record<string, unknown>;
  const target = iecLevels.find((level) => level === rawTarget);
  if (target === undefined) return null;
  if (rawAchieved === null) return { target, achieved: null, rationale: null, evidenceUrl: null };
  const achieved = achievableIecLevels.find((level) => level === rawAchieved);
  const evidenceUrl = parseHttpUrl(rawUrl, iecLevelUrlLimit);
  if (achieved === undefined || !evidenceUrl || typeof rawRationale !== 'string' || rawRationale.length > iecLevelRationaleLimit ||
    rawRationale.includes('\0') || !rawRationale.trim()) return null;
  return { target, achieved, evidenceUrl, rationale: rawRationale.trim() };
}
