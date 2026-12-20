import { sanitizeCraChecklist, type CraChecklist } from './craChecklist';
import { mergeChecklist } from './organisation';
import { sanitizeOperatingProfile, type OperatingProfile } from './protectionProfile';

export interface ReleaseComplianceSnapshot {
  schemaVersion: 1;
  checklist: CraChecklist;
  operatingProfile: OperatingProfile | null;
}

export function captureReleaseCompliance(
  organisationChecklist: unknown, projectChecklist: unknown, operatingProfile: unknown,
): ReleaseComplianceSnapshot {
  return {
    schemaVersion: 1,
    checklist: mergeChecklist(organisationChecklist, projectChecklist),
    operatingProfile: sanitizeOperatingProfile(operatingProfile),
  };
}

export function readReleaseCompliance(value: unknown): ReleaseComplianceSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { schemaVersion, checklist, operatingProfile } = value as Record<string, unknown>;
  if (schemaVersion !== 1 || !checklist || typeof checklist !== 'object' || Array.isArray(checklist)) return null;
  const profile = sanitizeOperatingProfile(operatingProfile);
  if (operatingProfile !== null && !profile) return null;
  return { schemaVersion: 1, checklist: sanitizeCraChecklist(checklist), operatingProfile: profile };
}
