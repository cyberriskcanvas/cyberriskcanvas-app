'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { saveMeasureJira } from '@/actions/measureJira';
import { useMeasureJiraT } from '@/i18n/measureJira';
import type { MeasureJiraLink, MeasureJiraTarget } from '@/utils/measureJira';
import type { MeasureWorkItem } from '@/utils/measurePlanning';

const secondary = 'rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const primary = 'rounded-md bg-indigo-700 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50';

type JiraMessage = Exclude<Awaited<ReturnType<typeof saveMeasureJira>>['status'], 'saved'> | 'failed';

export function MeasureJiraDialog({ item, target, versionLabel, canSync, canEdit, onChange, onClose }: {
  item: MeasureWorkItem & { jira: MeasureJiraLink | null };
  target: MeasureJiraTarget;
  versionLabel: string;
  canSync: boolean;
  canEdit: boolean;
  onChange: (link: MeasureJiraLink | null) => void;
  onClose: () => void;
}) {
  const { t, language } = useMeasureJiraT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fieldId = useId();
  const [link, setLink] = useState(item.jira);
  const [key, setKey] = useState(item.jira?.issueKey ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<JiraMessage | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  async function save(issueKey: string | null) {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const result = await saveMeasureJira(target, { issueKey, expected: link?.revision ?? null });
      if (result.status === 'saved' || result.status === 'conflict') {
        setLink(result.link);
        setKey(result.link?.issueKey ?? '');
        onChange(result.link);
      }
      if (result.status === 'saved') setSaved(true);
      else setError(result.status);
    } catch {
      setError('failed');
    } finally {
      setSaving(false);
    }
  }

  const date = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const changed = key.trim().toUpperCase() !== (link?.issueKey ?? '');
  return (
    <dialog ref={dialog} onClose={onClose} onCancel={(event) => { if (saving) event.preventDefault(); }} aria-labelledby={titleId}
      className="m-auto max-h-[85dvh] w-[min(94vw,34rem)] overflow-auto rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] shadow-xl backdrop:bg-black/40 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 break-words">
          <h2 id={titleId} className="text-base font-semibold">{t.title}</h2>
          <p className="text-sm font-medium">{item.title}</p>
          <p className="text-xs text-[#6b6460]">{item.diagramName} · {item.componentLabel} · {versionLabel}</p>
        </div>
        <button type="button" aria-label={t.close} disabled={saving} onClick={() => dialog.current?.close()} className="rounded p-1 hover:bg-[#f4f1ec] disabled:opacity-50">
          <X size={18} />
        </button>
      </header>
      {link && <div className="mt-4 rounded-md border border-[#eeeae4] p-3 text-sm">
        <a href={link.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline">
          {link.issueKey}<ArrowUpRight size={14} aria-hidden />
        </a>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 break-words text-xs">
          <dt className="font-medium">{t.status}</dt><dd>{link.issueStatus}</dd>
          <dt className="font-medium">{t.syncedAt}</dt><dd><time dateTime={link.syncedAt}>{date.format(new Date(link.syncedAt))}</time></dd>
        </dl>
      </div>}
      {canSync && <form className="mt-4 space-y-2" onSubmit={(event) => {
        event.preventDefault();
        if (!saving && key.trim()) void save(key);
      }}>
        <label htmlFor={fieldId} className="block text-sm font-medium">{t.issueKey}</label>
        <input id={fieldId} value={key} maxLength={60} disabled={saving} onChange={(event) => setKey(event.target.value)}
          autoComplete="off" className="w-full rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm" />
        {!link && <p className="text-xs text-[#6b6460]">{t.guidance}</p>}
        <button type="submit" disabled={saving || !key.trim()} className={primary}>{link && !changed ? t.sync : t.link}</button>
        {link && <button type="button" disabled={saving} className={`ml-2 ${secondary}`} onClick={() => void save(null)}>{t.unlink}</button>}
      </form>}
      {!canSync && canEdit && link && <button type="button" disabled={saving} className={`mt-3 ${secondary}`} onClick={() => void save(null)}>{t.unlink}</button>}
      {(saving || saved) && <p role="status" className="mt-3 text-sm">{saving ? t.saving : link ? t.saved : t.removed}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{t[error]}</p>}
    </dialog>
  );
}
