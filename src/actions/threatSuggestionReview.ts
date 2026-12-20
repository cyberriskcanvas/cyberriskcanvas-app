'use server';

import { randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { applyThreatReview, evaluateThreatReview, parseThreatReviewRequest, type ThreatReviewResult } from '@/utils/threatSuggestionReview';

export async function reviewThreatSuggestion(input: ComponentEditTarget & { threatId: string; review: unknown }) {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.threatId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  )) return { status: 'invalid' } as const;
  const request = parseThreatReviewRequest(input.review);
  if (!request) return { status: 'invalid' } as const;

  const result = await editActiveComponent<ThreatReviewResult>(input, async (data, user, _catalogue, { tx, projectId, nodeType }) => {
    if (nodeType !== 'hardware' && nodeType !== 'software') return { result: { status: 'missing' } };
    const now = new Date();
    const result = evaluateThreatReview(data, input.threatId, request, {
      reviewedBy: user.name || user.id, reviewedAt: now.toISOString(),
    }, randomUUID);
    if (result.status !== 'saved') return { result };

    await tx.auditLogEntry.create({
      data: {
        action: 'threat.review', actorId: user.id, targetType: 'threat', targetId: input.threatId, createdAt: now,
        details: {
          projectId, diagramId: input.diagramId, componentId: input.componentId, versionId: input.versionId,
          decision: request.action, revision: result.change.review.revision,
        },
      },
    });
    const { threats, risks, threatSuggestionReviews } = applyThreatReview(data, result.change);
    return { result, patch: { threats, risks, threatSuggestionReviews } };
  });
  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('threat-reviewed', {
      componentId: input.componentId, change: result.change,
    });
  }
  return result;
}
