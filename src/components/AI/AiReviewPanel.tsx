'use client';

import type { ReactNode } from 'react';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { AiReviewDecisionForm } from '@/components/AI/AiReviewDecisionForm';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { formatLocalDateTime } from '@/utils/dateFormat';

export type AiReviewRecord = {
  id: string;
  model: string;
  createdAt: Date | string;
  decision: string | null;
  decisionNote: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | string | null;
  stale: boolean;
};

export function AiReviewPanel<T extends AiReviewRecord>({
  reviews,
  selectedId,
  onSelectId,
  canGenerate,
  canDecide,
  showControls,
  contextLabel,
  limitsLabel,
  startLabel,
  staleLabel,
  emptyReadyNote,
  feedbackText,
  pending,
  compact = false,
  className = 'space-y-2',
  onGenerate,
  onDecide,
  renderReview,
}: {
  reviews: T[] | null | undefined;
  selectedId: string;
  onSelectId: (id: string) => void;
  canGenerate: boolean;
  canDecide: boolean;
  showControls: boolean;
  contextLabel: string;
  limitsLabel?: string;
  startLabel: string;
  staleLabel: string;
  emptyReadyNote?: string;
  feedbackText?: string;
  pending?: 'generating' | 'deciding';
  compact?: boolean;
  className?: string;
  onGenerate: () => void;
  onDecide: (id: string, decision: 'accepted' | 'dismissed', note: string) => void;
  renderReview: (review: T) => ReactNode;
}) {
  const { t: reviewT, lang } = useRequirementAiReviewT();
  const config = useAiAvailability();
  const selected = reviews?.find((entry) => entry.id === selectedId) ?? reviews?.[0];
  const busy = Boolean(pending);
  const textClass = compact ? 'text-xs' : 'text-sm';
  const buttonClass = compact
    ? 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50'
    : 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
  const decisionLabel = (decision: string | null) =>
    decision === 'accepted' ? reviewT.accepted : decision === 'dismissed' ? reviewT.dismissed : reviewT.pending;

  return (
    <section className={className}>
      {showControls && (
        <div className="space-y-2">
          <AiModelInfo config={config} context={contextLabel} light />
          {config && limitsLabel && <p className="text-xs text-[#6b6460]">{limitsLabel}</p>}
          {emptyReadyNote && <p className="text-xs text-[#6b6460]">{emptyReadyNote}</p>}
          <button type="button" className={buttonClass} disabled={!config || !canGenerate || busy} onClick={onGenerate}>
            {pending === 'generating' ? reviewT.generating : startLabel}
          </button>
        </div>
      )}
      {feedbackText && <p role="alert" className={`${textClass} text-amber-900`}>{feedbackText}</p>}
      {reviews === undefined && <p role="status" className={textClass}>{reviewT.loading}</p>}
      {reviews && !selected && <p className={`${textClass} text-[#6b6460]`}>{reviewT.noReviews}</p>}
      {selected && (
        <div className="space-y-2">
          <label className="block text-xs font-medium">
            {reviewT.history}
            <select
              aria-label={reviewT.history}
              value={selected.id}
              disabled={busy}
              onChange={(event) => onSelectId(event.target.value)}
              className="mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white p-2 text-sm"
            >
              {reviews?.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {formatLocalDateTime(entry.createdAt, lang, 'medium')} · {entry.model} · {decisionLabel(entry.decision)}
                </option>
              ))}
            </select>
          </label>
          {selected.stale && feedbackText !== staleLabel && (
            <p role="status" className={`${textClass} text-amber-900`}>{staleLabel}</p>
          )}
          {renderReview(selected)}
          {selected.decision ? (
            <div className={`break-words rounded border border-[#e5e1d8] bg-white p-2 ${textClass}`}>
              <p className="font-medium">{decisionLabel(selected.decision)}</p>
              {selected.reviewedAt && (
                <p className="text-xs text-[#6b6460]">
                  {selected.reviewedBy} · {formatLocalDateTime(selected.reviewedAt, lang, 'medium')}
                </p>
              )}
              <p className="whitespace-pre-wrap">{selected.decisionNote}</p>
            </div>
          ) : canDecide && (
            <AiReviewDecisionForm
              key={selected.id}
              stale={selected.stale}
              busy={busy}
              onDecide={(decision, note) => onDecide(selected.id, decision, note)}
            />
          )}
        </div>
      )}
    </section>
  );
}
