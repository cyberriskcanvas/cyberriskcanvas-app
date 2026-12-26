import type { Prisma } from '@/generated/prisma/client';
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

/** The archive is exported as JSON. It is never used to recalculate a gate. */
export function readReleaseGate(value: Prisma.JsonValue | undefined): Prisma.JsonObject | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1) return null;
  const gate = value.releaseGate;
  if (!gate || typeof gate !== 'object' || Array.isArray(gate) || gate.schemaVersion !== 1 || gate.pass !== true) return null;
  return gate;
}

/** Exports only recorded inputs, so older releases never inherit today's method or policies. */
export function readReleaseBasis(value: Prisma.JsonValue | undefined): Prisma.JsonObject | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1) return null;
  const { checklist, operatingProfile, riskAssessmentMethod, releaseGateDetails } = value;
  if (!checklist || typeof checklist !== 'object' || Array.isArray(checklist)) return null;
  return {
    schemaVersion: 1, checklist, operatingProfile,
    ...(riskAssessmentMethod && { riskAssessmentMethod }),
    ...(readReleaseGate(value) && releaseGateDetails && { releaseGateDetails }),
  };
}

export function readRiskDecisionEvidenceIds(value: Prisma.JsonValue | undefined): Set<string> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1) return new Set();
  const ids = value.riskDecisionEvidenceIds;
  return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
}
