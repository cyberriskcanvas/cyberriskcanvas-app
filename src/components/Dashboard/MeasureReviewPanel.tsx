'use client';

import { useEffect, useId, useState } from 'react';
import { getMeasureReview, saveMeasureReview } from '@/actions/measureReview';
import { useMeasureReviewT } from '@/i18n/measureReview';
import { measureReviewNoteLimit, type MeasureReviewEntry, type MeasureReviewState, type MeasureReviewStatus, type MeasureReviewTarget } from '@/utils/measureReview';

const secondary = 'rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const primary = 'rounded-md bg-indigo-700 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50';
type ReviewError = Exclude<Awaited<ReturnType<typeof saveMeasureReview>>, 'saved'> | 'failed';

export function MeasureReviewPanel({ target, frozen, onFacts, onStatus }: {
  target: MeasureReviewTarget;
  frozen: boolean;
  onFacts: (facts: MeasureReviewState['facts']) => void;
  onStatus: (target: MeasureReviewTarget, status: MeasureReviewStatus) => void;
}) {
  const { t, language } = useMeasureReviewT();
  const noteId = useId();
  const headingId = useId();
  const [review, setReview] = useState<MeasureReviewState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ReviewError | null>(null);
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useState('');
  const [retry, setRetry] = useState(0);
  const { projectId, versionId, diagramId, componentId, measureId } = target;

  useEffect(() => {
    let active = true;
    const scope = { projectId, versionId, diagramId, componentId, measureId };
    getMeasureReview(scope).then((result) => {
      if (!active) return;
      setReview(result);
      if (result) { onFacts(result.facts); onStatus(scope, result.status); }
      else setError('unavailable');
    }).catch(() => {
      if (active) setError('failed');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [projectId, versionId, diagramId, componentId, measureId, onFacts, onStatus, retry]);

  async function submit(command: Parameters<typeof saveMeasureReview>[1]) {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const result = await saveMeasureReview(target, command);
      const state = await getMeasureReview(target);
      setReview(state);
      if (state) { onFacts(state.facts); onStatus(target, state.status); }
      if (result === 'saved') { setSaved(true); setNote(''); }
      else setError(result);
    } catch {
      setError('failed');
    } finally {
      setSaving(false);
    }
  }

  async function loadOlder() {
    if (!review?.next) return;
    setLoading(true);
    try {
      const page = await getMeasureReview(target, review.next);
      if (page) setReview((current) => current && ({ ...current, entries: [...current.entries, ...page.entries], next: page.next }));
      else setError('unavailable');
    } catch {
      setError('failed');
    } finally {
      setLoading(false);
    }
  }

  const date = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const latest = review?.entries[0];
  function entry(record: MeasureReviewEntry) {
    return <div className="space-y-0.5 break-words py-1 text-xs text-[#6b6460]">
      <p>{t.requestedBy(record.requesterName)} · <time dateTime={record.requestedAt}>{date.format(new Date(record.requestedAt))}</time></p>
      {record.decidedAt && record.reviewerName && record.decision && <p>
        {t.statuses[record.decision]} · {t.decidedBy(record.reviewerName)} · <time dateTime={record.decidedAt}>{date.format(new Date(record.decidedAt))}</time>
      </p>}
      {record.note && <p className="whitespace-pre-wrap text-sm text-[#3d3a36]">{record.note}</p>}
    </div>;
  }

  return (
    <section aria-labelledby={headingId} className="mt-4 space-y-2 border-t border-[#eeeae4] pt-3 text-sm">
      <h3 id={headingId} className="font-semibold">{t.title}</h3>
      {review && <>
        <p className="font-medium">{t.statuses[review.status]}</p>
        {review.facts.description && <p className="max-h-36 overflow-auto whitespace-pre-wrap break-words text-[#3d3a36]">{review.facts.description}</p>}
        {review.evidenceLink && <a className="font-medium text-indigo-700 underline" href={review.evidenceLink} target="_blank" rel="noreferrer">{t.manualProof}</a>}
        {review.status === 'stale' && <p className="text-[#6b6460]">{t.stale}</p>}
        {!frozen && !review.ready && <p className="text-[#6b6460]">{t.readyRule}</p>}
        {!frozen && review.status === 'changes-requested' && <p className="text-[#6b6460]">{t.revised}</p>}
        {latest && entry(latest)}
        {review.needsReviewer && <p className="text-[#6b6460]">{t.reviewerRule}</p>}
        {review.canRequest && <button type="button" className={primary} disabled={loading || saving}
          onClick={() => void submit({ type: 'request', basis: review.basis })}>{t.request}</button>}
        {review.canDecide && latest && <div className="space-y-2">
          <label htmlFor={noteId} className="font-medium">{t.note}</label>
          <textarea id={noteId} value={note} rows={2} maxLength={measureReviewNoteLimit} disabled={saving}
            onChange={(event) => setNote(event.target.value)} className="block w-full rounded-md border border-[#ded9cf] px-2 py-1.5" />
          <p className="text-xs text-[#6b6460]">{t.returnHint}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={loading || saving}
              onClick={() => void submit({ type: 'decide', id: latest.id, decision: 'approved', note })}>{t.approve}</button>
            <button type="button" className={secondary} disabled={loading || saving || !note.trim()}
              onClick={() => void submit({ type: 'decide', id: latest.id, decision: 'changes-requested', note })}>{t.return}</button>
          </div>
        </div>}
        {review.entries.length > 1 && <details className="pt-1">
          <summary className="cursor-pointer text-xs font-medium">{t.earlier}</summary>
          <ol className="mt-1 divide-y divide-[#eeeae4]">
            {review.entries.slice(1).map((record) => <li key={record.id}>{entry(record)}</li>)}
          </ol>
          {review.next && <button type="button" disabled={loading || saving} className={secondary} onClick={() => void loadOlder()}>{t.more}</button>}
        </details>}
      </>}
      {(loading || saving || saved) && <p role="status" className="text-[#6b6460]">{saving ? t.saving : loading ? t.loading : t.saved}</p>}
      {error && <p role="alert" className="text-red-700">{t[error]}{' '}
        {error === 'failed' && !review && <button type="button" className="font-medium underline" onClick={() => {
          setLoading(true);
          setError(null);
          setRetry((value) => value + 1);
        }}>{t.retry}</button>}
      </p>}
    </section>
  );
}
