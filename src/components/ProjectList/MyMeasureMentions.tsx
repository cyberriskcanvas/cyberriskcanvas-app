'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AtSign, ChevronDown } from 'lucide-react';
import { dismissMyMeasureMention, listMyMeasureMentions } from '@/actions/measureDiscussion';
import { useMeasureDiscussionT } from '@/i18n/measureDiscussion';

export function MyMeasureMentions({ embedded = false, onCount }: {
  embedded?: boolean;
  onCount?: (count: string | null) => void;
} = {}) {
  const { t } = useMeasureDiscussionT();
  const [mentions, setMentions] = useState<Awaited<ReturnType<typeof listMyMeasureMentions>> | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [dismissError, setDismissError] = useState(false);
  const [dismissing, setDismissing] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    function load() {
      listMyMeasureMentions().then((result) => {
        if (active) { setMentions(result); setLoadError(false); }
      }).catch(() => {
        if (active) setLoadError(true);
      });
    }
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') load();
    }
    load();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisibilityChange); };
  }, [refresh]);

  async function dismiss(id: string) {
    setDismissing(id);
    setDismissError(false);
    try {
      await dismissMyMeasureMention(id);
      setMentions((current) => current && ({ ...current, entries: current.entries.filter((item) => item.id !== id) }));
      setRefresh((value) => value + 1);
    } catch {
      setDismissError(true);
    } finally {
      setDismissing(null);
    }
  }

  const count = mentions && mentions.entries.length > 0
    ? String(mentions.entries.length) + (mentions.hasMore ? '+' : '')
    : null;

  useEffect(() => {
    onCount?.(count);
  }, [onCount, count]);

  if (embedded) {
    return (
      <div className="border-t border-[#eeeae4] px-4 py-3">
        {!mentions && !loadError && <p role="status" className="text-sm text-[#6b6460]">…</p>}
        {mentions && mentions.entries.length === 0 && !loadError && (
          <p className="text-sm text-[#6b6460]">{t.inboxEmpty}</p>
        )}
        {mentions && mentions.entries.length > 0 && (
          <ul className="divide-y divide-[#eeeae4]">
            {mentions.entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <Link prefetch={false} href={entry.href} className="min-w-0 flex-1 break-words text-sm text-indigo-700 hover:underline">
                  <span className="block font-medium">{entry.projectName} · {entry.authorName}</span>
                  <span className="block text-xs text-[#6b6460]">{entry.preview}</span>
                </Link>
                <button type="button" disabled={dismissing !== null} onClick={() => void dismiss(entry.id)}
                  className="rounded-md border border-[#e5e1d8] px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50">
                  {t.dismiss}
                </button>
              </li>
            ))}
          </ul>
        )}
        {loadError && <p role="alert" className="text-sm text-red-700">{t.inboxFailed}{' '}
          <button type="button" onClick={() => setRefresh((value) => value + 1)} className="font-medium underline">{t.retry}</button>
        </p>}
        {dismissError && <p role="alert" className="mt-2 text-sm text-red-700">{t.dismissFailed}</p>}
      </div>
    );
  }

  if (!mentions?.entries.length && !loadError) return null;
  return (
    <details className="group mb-6 rounded-xl border border-[#e5e1d8] bg-white">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold text-[#1a1917] hover:bg-[#faf9f7]">
        <AtSign size={17} className="shrink-0" aria-hidden /> {t.inbox}
        {count && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800">{t.newCount(count)}</span>}
        <ChevronDown size={16} className="ml-auto shrink-0 text-[#6b6460] group-open:rotate-180" aria-hidden />
      </summary>
      {mentions && <ul className="divide-y divide-[#eeeae4] border-t border-[#eeeae4] px-4">
        {mentions.entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <Link prefetch={false} href={entry.href} className="min-w-0 flex-1 break-words text-sm text-indigo-700 hover:underline">
              <span className="block font-medium">{entry.projectName} · {entry.authorName}</span>
              <span className="block text-xs text-[#6b6460]">{entry.preview}</span>
            </Link>
            <button type="button" disabled={dismissing !== null} onClick={() => void dismiss(entry.id)}
              className="rounded-md border border-[#e5e1d8] px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50">
              {t.dismiss}
            </button>
          </li>
        ))}
      </ul>}
      {loadError && <p role="alert" className="px-4 pb-3 text-sm text-red-700">{t.inboxFailed}{' '}
        <button type="button" onClick={() => setRefresh((value) => value + 1)} className="font-medium underline">{t.retry}</button>
      </p>}
      {dismissError && <p role="alert" className="px-4 pb-3 text-sm text-red-700">{t.dismissFailed}</p>}
    </details>
  );
}
