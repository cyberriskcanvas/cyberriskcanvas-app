import type { MeasureTarget } from './measurePlanning';
import type { MeasureEvidenceFile } from './measureEvidence';
import type { VerificationStatus, VerificationTest } from './measureVerification';

export type MeasureReviewTarget = MeasureTarget & { projectId: string; versionId: string };
export type MeasureReviewDecision = 'approved' | 'changes-requested';
export type MeasureReviewStatus = 'none' | 'pending' | 'stale' | MeasureReviewDecision;
export type MeasureReviewEntry = {
  id: string;
  attempt: number;
  requesterName: string;
  requestedAt: string;
  decision: MeasureReviewDecision | null;
  reviewerName: string | null;
  decidedAt: string | null;
  note: string | null;
};
export type MeasureReviewState = {
  status: MeasureReviewStatus;
  basis: string;
  evidenceLink: string | null;
  facts: {
    title: string;
    description?: string;
    verification: VerificationStatus;
    verificationTests: VerificationTest[];
    evidenceFiles: MeasureEvidenceFile[];
  };
  ready: boolean;
  canRequest: boolean;
  canDecide: boolean;
  needsReviewer: boolean;
  entries: MeasureReviewEntry[];
  next: number | null;
};

export const measureReviewNoteLimit = 2000;

export function readMeasureReviewTarget(value: MeasureReviewTarget): MeasureReviewTarget | null {
  if (!value) return null;
  const { projectId, versionId, diagramId, componentId, measureId } = value;
  if (![projectId, versionId, diagramId, componentId, measureId].every((id) =>
    typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('\0'))) return null;
  return { projectId, versionId, diagramId, componentId, measureId };
}

export function measureReviewDecision(value: unknown): MeasureReviewDecision | null {
  return value === 'approved' || value === 'changes-requested' ? value : null;
}

export function parseMeasureReviewDecision(decision: unknown, note: unknown) {
  const status = measureReviewDecision(decision);
  if (!status || typeof note !== 'string' || note.length > measureReviewNoteLimit || note.includes('\0')) return null;
  const text = note.trim();
  if (status === 'changes-requested' && !text) return null;
  return { decision: status, note: text || null };
}

export function measureReviewStatus(record: { basis: string; decision: string | null } | null | undefined, basis: string): MeasureReviewStatus {
  if (!record) return 'none';
  if (record.basis !== basis) return 'stale';
  return measureReviewDecision(record.decision) ?? 'pending';
}

export function isIndependentMeasureReviewer(
  userId: string,
  requesterId: string,
  ownerId: string | null | undefined,
  deputyId: string | null | undefined,
) {
  return userId !== requesterId && userId !== ownerId && userId !== deputyId;
}
