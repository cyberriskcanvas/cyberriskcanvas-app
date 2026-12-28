'use client';

import { useCallback, useEffect, useState } from 'react';
import { getResidualRiskReview, saveResidualRiskReview } from '@/actions/residualRiskReview';
import { useResidualReviewT } from '@/i18n/residualRiskReview';
import { measureEvidenceDownloadHref } from '@/utils/measureEvidence';
import { measureReviewNoteLimit } from '@/utils/measureReview';

type State = Awaited<ReturnType<typeof getResidualRiskReview>>;
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#eeeae4] disabled:opacity-50';

export function ResidualRiskReviewPanel({ diagramId, versionId, componentId, riskId, assessmentKey }: {
  diagramId: string; versionId: string; componentId: string; riskId: string; assessmentKey: string;
}) {
  const t = useResidualReviewT();
  const [review, setReview] = useState<State | undefined>();
  const [error, setError] = useState<keyof typeof t.errors | null>(null);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState('');

  const fetchReview = useCallback(() => getResidualRiskReview({ diagramId, versionId, componentId, riskId }),
    [diagramId, versionId, componentId, riskId]);
  useEffect(() => {
    let current = true;
    setError(null);
    fetchReview().then((result) => { if (current) { setReview(result); setError(null); } })
      .catch(() => { if (current) setError('failed'); });
    return () => { current = false; };
  }, [assessmentKey, fetchReview]);

  async function act(command?: Parameters<typeof saveResidualRiskReview>[1]) {
    setPending(true);
    setError(null);
    try {
      if (command) {
        const outcome = await saveResidualRiskReview({ diagramId, versionId, componentId, riskId }, command);
        if (outcome !== 'saved') setError(outcome);
        else setNote('');
      }
      setReview(await fetchReview());
    } catch {
      setError('failed');
    } finally {
      setPending(false);
    }
  }

  return <section aria-label={t.title} className="space-y-2 bg-[#faf9f7] p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {review && <p role="status" className="font-semibold">{t.statuses[review.status]}</p>}
      <button type="button" className={button} disabled={pending} onClick={() => act()}>{t.reload}</button>
    </div>
    {error && <p role="alert" className="text-red-700">{t.errors[error]}</p>}
    {review === undefined && !error && <p role="status">{t.loading}</p>}
    {review === null && !error && <p>{t.errors.missing}</p>}
    {review && <>
      {!review.assessed && <p>{t.noAssessor}</p>}
      {review.missingEvidence && <p className="text-amber-900">{t.missingEvidence}</p>}
      {review.needsReviewer && <p>{t.needsReviewer}</p>}
      {review.status === 'changes-requested' && <p>{t.revise}</p>}
      {review.assessment && <p className="whitespace-pre-wrap break-words">
        {review.assessment.likelihood} × {review.assessment.impact} · {review.assessment.rationale}
      </p>}
      {review.files.length > 0 && <ul className="flex flex-wrap gap-3">
        {review.files.map(({ id, name }) => <li key={id}><a href={measureEvidenceDownloadHref(review.projectId, id)}
          className="text-indigo-700 hover:underline">{name}</a></li>)}
      </ul>}
      {review.entry && <div className="space-y-1 text-xs text-[#6b6460]">
        <p>{t.requestedBy} {review.entry.requesterName} · {review.entry.requestedAt.slice(0, 10)}</p>
        {review.entry.reviewerName && <p>{t.reviewedBy} {review.entry.reviewerName} · {review.entry.decidedAt?.slice(0, 10)}</p>}
        {review.entry.note && <p className="whitespace-pre-wrap break-words">{review.entry.note}</p>}
      </div>}
      {review.canRequest && <button type="button" className={button} disabled={pending}
        onClick={() => act({ type: 'request', basis: review.basis })}>{t.request}</button>}
      {review.canDecide && review.entry && <div className="space-y-2">
        <label className="grid gap-1">
          {t.note}
          <textarea maxLength={measureReviewNoteLimit} rows={2} value={note} disabled={pending}
            className="w-full max-w-xl rounded-md border border-[#ded9cf] bg-white p-2"
            onChange={(event) => setNote(event.currentTarget.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={pending}
            onClick={() => act({ type: 'decide', id: review.entry!.id, decision: 'approved', note })}>{t.approve}</button>
          <button type="button" className={button} disabled={pending || !note.trim()}
            onClick={() => act({ type: 'decide', id: review.entry!.id, decision: 'changes-requested', note })}>{t.return}</button>
        </div>
      </div>}
    </>}
  </section>;
}
