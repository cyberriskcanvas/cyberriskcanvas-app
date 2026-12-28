import type { ScopedMeasureTarget } from './measurePlanning';
import { isRecordId } from './validation';

export type MeasureDiscussionTarget = ScopedMeasureTarget;
export type DiscussionCursor = { id: string; createdAt: string };
export const measureCommentMaxLength = 4000;
export const measureCommentMentionLimit = 20;

export function isDiscussionId(value: unknown): value is string {
  return isRecordId(value);
}

export function isMeasureCommentId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
}

export function parseMeasureComment(body: unknown, mentionIds: unknown) {
  if (typeof body !== 'string' || body.length > measureCommentMaxLength || !body.trim() || body.includes('\0')) return null;
  if (!Array.isArray(mentionIds) || mentionIds.length > measureCommentMentionLimit || !mentionIds.every(isDiscussionId)) return null;
  return { body: body.trim(), mentionIds: [...new Set<string>(mentionIds)] };
}
