'use client';

import { useState } from 'react';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { aiReviewDecisionLimit } from '@/lib/aiSuggestions';

const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';

export function AiReviewDecisionForm({ stale, busy, onDecide }: {
  stale: boolean; busy: boolean; onDecide: (decision: 'accepted' | 'dismissed', note: string) => void;
}) {
  const { t } = useRequirementAiReviewT();
  const [note, setNote] = useState('');
  return <div className="space-y-2">
    <label className="block text-xs font-medium">{t.comment}
      <textarea className="mt-1 block w-full rounded-md border border-[#ded9cf] p-2 text-sm" rows={2}
        disabled={busy} value={note} maxLength={aiReviewDecisionLimit} onChange={(event) => setNote(event.target.value)} />
    </label>
    <div className="flex flex-wrap gap-2">
      {!stale && <button type="button" className={button} disabled={busy || !note.trim()} onClick={() => onDecide('accepted', note)}>{t.accept}</button>}
      <button type="button" className={button} disabled={busy || !note.trim()} onClick={() => onDecide('dismissed', note)}>{t.dismiss}</button>
    </div>
  </div>;
}
