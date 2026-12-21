'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { getMeasureDiscussion, postMeasureComment } from '@/actions/measureDiscussion';
import { useMeasureDiscussionT } from '@/i18n/measureDiscussion';
import { measureCommentMaxLength, measureCommentMentionLimit, type DiscussionCursor } from '@/utils/measureDiscussion';
import type { MeasureWorkItem } from '@/utils/measurePlanning';
import { cn } from '@/utils/cn';

type Discussion = NonNullable<Awaited<ReturnType<typeof getMeasureDiscussion>>>;
type PostError = Exclude<Awaited<ReturnType<typeof postMeasureComment>>['status'], 'saved'> | 'postFailed';
const fieldClass = 'w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm disabled:opacity-60';
const secondaryButton = 'rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm hover:bg-[#f4f1ec] disabled:opacity-50';

export function MeasureDiscussionDialog({ item, projectId, versionId, versionLabel, focusId, onClose }: {
  item: MeasureWorkItem;
  projectId: string;
  versionId: string;
  versionLabel: string;
  focusId?: string;
  onClose: () => void;
}) {
  const { t, language } = useMeasureDiscussionT();
  const modal = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const mentionId = useId();
  const requestId = useRef<string | null>(null);
  const [discussion, setDiscussion] = useState<Discussion | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [body, setBody] = useState('');
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<PostError | null>(null);
  const [posted, setPosted] = useState(false);
  const [retry, setRetry] = useState(0);
  const { diagramId, componentId, measureId } = item;
  const target = { projectId, versionId, diagramId, componentId, measureId };

  useEffect(() => { if (!modal.current?.open) modal.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    getMeasureDiscussion({ projectId, versionId, diagramId, componentId, measureId }, null, focusId).then((result) => {
      if (active) setDiscussion(result);
    }).catch(() => {
      if (active) setLoadError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [projectId, versionId, diagramId, componentId, measureId, focusId, retry]);

  async function loadOlder(cursor: DiscussionCursor) {
    setLoading(true);
    setLoadError(false);
    try {
      const page = await getMeasureDiscussion(target, cursor);
      if (page) setDiscussion((current) => current && ({
        ...current, canPost: page.canPost, entries: [...current.entries, ...page.entries], next: page.next,
      }));
      else setDiscussion((current) => current && ({ ...current, canPost: false, next: null }));
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  function updateMentions(next: string[]) {
    requestId.current = null;
    setMentionIds(next);
    setPosted(false);
    setPostError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!discussion?.canPost || !body.trim() || posting || loading) return;
    requestId.current ??= crypto.randomUUID();
    setPosting(true);
    setPostError(null);
    setPosted(false);
    try {
      const result = await postMeasureComment(target, requestId.current, body, mentionIds);
      if (result.status === 'saved') {
        setDiscussion((current) => current && ({ ...current, entries: [result.entry, ...current.entries.filter(({ id }) => id !== result.entry.id)] }));
        requestId.current = null;
        setBody('');
        setMentionIds([]);
        setPosted(true);
      } else {
        setPostError(result.status);
      }
    } catch {
      setPostError('postFailed');
    } finally {
      setPosting(false);
    }
  }

  const timestamp = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const members = discussion?.members ?? [];
  const focused = discussion?.focused;
  const pageEntries = discussion?.entries ?? [];
  const entries = focused ? [focused, ...pageEntries.filter(({ id }) => id !== focused.id)] : pageEntries;

  return (
    <dialog ref={modal} onClose={onClose} onCancel={(event) => { if (posting) event.preventDefault(); }} aria-labelledby={titleId}
      className="m-auto max-h-[85dvh] w-[min(94vw,36rem)] overflow-auto rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] shadow-xl backdrop:bg-black/40 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 break-words">
          <h2 id={titleId} className="text-base font-semibold">{t.title}</h2>
          <p className="text-sm font-medium">{item.title}</p>
          <p className="text-xs text-[#6b6460]">{item.diagramName} · {item.componentLabel} · {versionLabel}</p>
        </div>
        <button type="button" aria-label={t.close} disabled={posting} onClick={() => modal.current?.close()}
          className="rounded p-1 hover:bg-[#f4f1ec] disabled:opacity-50"><X size={18} /></button>
      </header>
      {discussion?.canPost && (
        <form className="mt-4 space-y-3" onSubmit={submit}>
          <div>
            <label htmlFor={bodyId} className="mb-1 block text-sm font-medium">{t.comment}</label>
            <textarea id={bodyId} rows={3} value={body} required maxLength={measureCommentMaxLength} disabled={posting}
              className={fieldClass} onChange={(event) => {
                requestId.current = null;
                setBody(event.target.value);
                setPosted(false);
                setPostError(null);
              }} />
          </div>
          {members.length > 0 && <div>
            <label htmlFor={mentionId} className="mb-1 block text-xs font-medium">{t.mention}</label>
            <select id={mentionId} className={fieldClass} value="" disabled={posting || mentionIds.length >= measureCommentMentionLimit}
              onChange={(event) => updateMentions([...mentionIds, event.target.value])}>
              <option value="" disabled>{t.mention}</option>
              {members.filter(({ id }) => !mentionIds.includes(id)).map(({ id, name, email }) => (
                <option key={id} value={id}>{name} · {email}</option>
              ))}
            </select>
            {mentionIds.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">
              {members.filter(({ id }) => mentionIds.includes(id)).map(({ id, name }) => (
                <li key={id}><button type="button" disabled={posting} aria-label={t.removeMention(name)}
                  className="inline-flex max-w-full items-center gap-1 rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-800 hover:bg-indigo-100"
                  onClick={() => updateMentions(mentionIds.filter((value) => value !== id))}>@{name} <X size={12} aria-hidden /></button></li>
              ))}
            </ul>}
          </div>}
          <button type="submit" disabled={!body.trim() || posting || loading}
            className="rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50">
            {posting ? t.posting : t.post}
          </button>
          {posted && <p role="status" className="text-sm text-[#3d3a36]">{t.posted}</p>}
          {postError && <p role="alert" className="text-sm text-red-700">{t[postError]}</p>}
        </form>
      )}
      {discussion && !discussion.canPost && <p className="mt-3 text-sm text-[#6b6460]">{t.readOnly}</p>}
      {discussion && entries.length === 0 && <p className="mt-4 border-t border-[#eeeae4] pt-3 text-sm text-[#6b6460]">{t.empty}</p>}
      {entries.length > 0 && <ol className="mt-4 divide-y divide-[#eeeae4] border-y border-[#eeeae4]">
        {entries.map((entry) => (
          <li key={entry.id} className={cn('space-y-1.5 py-3 break-words', entry.id === focused?.id && 'bg-indigo-50 px-2')}>
            <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-[#6b6460]">
              <span className="font-medium text-[#1a1917]">{entry.authorName}</span>
              <time dateTime={entry.createdAt}>{timestamp.format(new Date(entry.createdAt))}</time>
            </p>
            <p className="whitespace-pre-wrap text-sm">{entry.body}</p>
            {entry.mentions.length > 0 && <ul className="flex flex-wrap gap-1.5">
              {entry.mentions.map(({ userId, displayName }) => <li key={userId} className="rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-800">@{displayName}</li>)}
            </ul>}
          </li>
        ))}
      </ol>}
      {loading && <p role="status" className="mt-3 text-sm text-[#6b6460]">{t.loading}</p>}
      {loadError && <p role="alert" className="mt-3 text-sm text-red-700">{t.loadFailed}</p>}
      {!loading && !loadError && !discussion && <p className="mt-3 text-sm text-[#6b6460]">{t.unavailable}</p>}
      {(discussion?.next || loadError) && (
        <button type="button" disabled={loading || posting} onClick={() => {
          if (discussion?.next) void loadOlder(discussion.next);
          else { setLoading(true); setLoadError(false); setRetry((value) => value + 1); }
        }} className={cn('mt-3', secondaryButton)}>{loadError ? t.retry : t.more}</button>
      )}
    </dialog>
  );
}
