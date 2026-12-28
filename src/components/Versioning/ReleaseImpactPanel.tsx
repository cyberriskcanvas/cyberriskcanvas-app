'use client';

import { useEffect, useRef, useState } from 'react';
import { completeReleaseImpact, getReleaseImpact } from '@/actions/releaseImpact';
import { useReleaseImpactT } from '@/i18n/releaseImpact';
import { useReleaseImpactAiT } from '@/i18n/releaseImpactAi';
import { ReleaseImpactAiSummary } from './ReleaseImpactAiSummary';

type State = Awaited<ReturnType<typeof getReleaseImpact>>;
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#eeeae4] disabled:opacity-50';

export function ReleaseImpactPanel({ projectId }: { projectId: string }) {
  const t = useReleaseImpactT();
  const ai = useReleaseImpactAiT();
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<'failed' | 'already' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [focusedItem, setFocusedItem] = useState<string>();
  const focusedRow = useRef<HTMLLIElement>(null);
  const loadSeq = useRef(0);

  useEffect(() => {
    if (focusedItem) focusedRow.current?.focus();
  }, [focusedItem, showDone]);

  async function load(versionId?: string) {
    const seq = ++loadSeq.current;
    setLoading(true);
    setFeedback(null);
    setEditing(null);
    setAiOpen(false);
    setFocusedItem(undefined);
    try {
      const result = await getReleaseImpact(projectId, versionId);
      if (seq !== loadSeq.current) return;
      setState(result);
    } catch {
      if (seq === loadSeq.current) setFeedback('failed');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }

  async function save(itemId: string) {
    if (!state?.versionId || loading || !note.trim()) return;
    const seq = ++loadSeq.current;
    setLoading(true);
    setFeedback(null);
    try {
      const result = await completeReleaseImpact(projectId, state.versionId, itemId, note);
      if (seq !== loadSeq.current) return;
      if (result === 'invalid') {
        setFeedback('failed');
        return;
      }
      const next = await getReleaseImpact(projectId, state.versionId);
      if (seq !== loadSeq.current) return;
      setState(next);
      setEditing(null);
      setShowDone(true);
      if (result === 'reviewed') setFeedback('already');
    } catch {
      if (seq === loadSeq.current) setFeedback('failed');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }

  const impact = state?.impact;
  const reviews = new Map(impact?.reviews.map((entry) => [entry.itemId, entry]));
  const open = impact?.items.filter(({ id }) => !reviews.has(id)) ?? [];
  const visible = showDone ? impact?.items ?? [] : open;
  return <details className="rounded-xl border border-[#e5e1d8] bg-white p-3 sm:p-5" onToggle={(event) => {
    if (event.currentTarget.open && !state && !loading && !feedback) void load();
  }}>
    <summary className="cursor-pointer text-sm font-semibold">{t.title}</summary>
    <div className="mt-3 space-y-3 text-sm">
      {!!state?.versions.length && <label className="flex flex-wrap items-center gap-2">
        {t.release}
        <select value={state.versionId} disabled={loading} onChange={(event) => load(event.currentTarget.value)}
          className="max-w-full rounded-md border border-[#ded9cf] bg-white px-2 py-1.5 text-sm">
          {state.versions.map(({ id, number, label }) => <option key={id} value={id}>v{number}{label && ` · ${label}`}</option>)}
        </select>
      </label>}
      {loading && <p role="status">{t.loading}</p>}
      {feedback && <div className="flex flex-wrap items-center gap-2">
        <p role={feedback === 'failed' ? 'alert' : 'status'}>{t[feedback]}</p>
        {feedback === 'failed' && <button type="button" className={button} disabled={loading}
          onClick={() => load(state?.versionId)}>{t.retry}</button>}
      </div>}
      {state && !state.versions.length && <p>{t.noRelease}</p>}
      {!!state?.versions.length && !impact && <p>{t.legacy}</p>}
      {impact?.baselineNumber != null && <p className="text-xs text-[#6b6460]">{t.baseline(impact.baselineNumber)}</p>}
      {impact?.status === 'first-release' && <p>{t.first}</p>}
      {impact?.status === 'missing-baseline' && <p>{t.missing}</p>}
      {impact?.status === 'ready' && (impact.items.length === 0 ? <p>{t.none}</p> : <>
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="font-medium">{t.open(open.length)}</p>
          {reviews.size > 0 && <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.currentTarget.checked)} />
            {t.showDone}
          </label>}
        </div>
        {state?.versionId && <div className="rounded-md border border-[#e5e1d8] bg-[#faf9f7] p-2.5">
          <button type="button" aria-expanded={aiOpen} className="w-full text-left text-sm font-semibold text-indigo-800"
            onClick={() => setAiOpen(!aiOpen)}>{ai.title}</button>
          {aiOpen && <ReleaseImpactAiSummary key={state.versionId} projectId={projectId} versionId={state.versionId}
            writable={state.writable} items={impact.items} reviewCount={reviews.size} onShow={(id) => {
              setShowDone(true);
              if (focusedItem === id && focusedRow.current) focusedRow.current.focus();
              setFocusedItem(id);
            }} />}
        </div>}
        {!visible.length && <p>{t.allDone}</p>}
        {!!visible.length && <ul className="max-h-[28rem] divide-y divide-[#eeeae4] overflow-auto">
          {visible.map((item) => {
            const review = reviews.get(item.id);
            return <li key={item.id} tabIndex={focusedItem === item.id ? -1 : undefined}
              ref={focusedItem === item.id ? focusedRow : undefined}
              className={`space-y-1 break-words py-2 ${focusedItem === item.id ? 'rounded bg-indigo-50 px-1 focus-visible:outline-indigo-600' : ''}`}>
              <p className="font-medium">{t.kinds[item.kind]} · {item.label || t.product}</p>
              <p className="text-xs text-[#6b6460]">{[item.location, t.reasons[item.reason]].filter(Boolean).join(' · ')}</p>
              {review ? <>
                <p className="text-xs">{t.done} · {review.reviewer} · {review.reviewedAt.slice(0, 10)}</p>
                <p className="whitespace-pre-wrap text-xs">{review.note}</p>
              </> : state?.writable && (editing === item.id ? (
                <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); void save(item.id); }}>
                  <label className="grid gap-1 text-xs">
                    {t.note}
                    <textarea value={note} onChange={(event) => setNote(event.currentTarget.value)} maxLength={2000}
                      required disabled={loading} rows={2} className="w-full max-w-xl rounded-md border border-[#ded9cf] p-2" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button className={button} type="submit" disabled={loading || !note.trim()}>{t.save}</button>
                    <button className={button} type="button" disabled={loading} onClick={() => setEditing(null)}>{t.cancel}</button>
                  </div>
                </form>
              ) : <button type="button" className={button} disabled={loading} onClick={() => { setEditing(item.id); setNote(''); }}>{t.edit}</button>)}
            </li>;
          })}
        </ul>}
      </>)}
    </div>
  </details>;
}
