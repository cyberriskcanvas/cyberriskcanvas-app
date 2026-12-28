'use client';

import { useId, useState } from 'react';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import type { Risk, Threat } from '@/types';
import { riskRatings, STRIDE_RISK_DEFAULTS } from '@/utils/riskAssessment';
import { maxThreatRejectionReasonLength } from '@/utils/threatSuggestionReview';

export type ThreatReviewFormInput = { action: 'reject'; reason: string }
  | ({ action: 'assess' } & Pick<Risk, 'likelihood' | 'impact'>);

const fieldClass = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';

export function ThreatReviewForm({ action, threat, pending, onCancel, onSave }: {
  action: ThreatReviewFormInput['action'];
  threat: Threat;
  pending: boolean;
  onCancel: () => void;
  onSave: (input: ThreatReviewFormInput) => void;
}) {
  const t = useRiskAssessmentT();
  const fieldId = useId();
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState(STRIDE_RISK_DEFAULTS[threat.stride]);

  return (
    <form className="space-y-3 rounded-lg bg-[#f7f5f0] p-3" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      if (action === 'assess') onSave({ action, ...rating });
      if (action === 'reject' && reason.trim()) onSave({ action, reason });
    }}>
      {action === 'reject' ? (
        <div className="grid max-w-lg gap-1 text-sm font-medium">
          <label htmlFor={fieldId}>{t.threatReview.reason}</label>
          <textarea id={fieldId} autoFocus required rows={2} maxLength={maxThreatRejectionReasonLength} disabled={pending}
            className={fieldClass} value={reason} onChange={(event) => setReason(event.target.value)} />
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {(['likelihood', 'impact'] as const).map((dimension) => (
            <div key={dimension} className="grid gap-1 text-sm font-medium">
              <label htmlFor={fieldId + dimension}>{t[dimension]}</label>
              <select id={fieldId + dimension} autoFocus={dimension === 'likelihood'} className={fieldClass} disabled={pending}
                value={rating[dimension]} onChange={(event) => {
                  const value = riskRatings.find((candidate) => String(candidate) === event.target.value);
                  if (value) setRating((previous) => ({ ...previous, [dimension]: value }));
                }}>
                {riskRatings.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending || (action === 'reject' && !reason.trim())}
          className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#334155] disabled:opacity-50">
          {pending ? t.saving : action === 'reject' ? t.threatReview.saveRejection : t.threatReview.saveRating}
        </button>
        <button type="button" disabled={pending} onClick={onCancel} className={fieldClass}>{t.cancel}</button>
      </div>
    </form>
  );
}
