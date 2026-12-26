'use client';

import { useId, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { saveMeasureJira } from '@/actions/measureJira';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { useMeasureJiraT } from '@/i18n/measureJira';
import { formatLocalDateTime } from '@/utils/dateFormat';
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
  const fieldId = useId();
  const [link, setLink] = useState(item.jira);
  const [key, setKey] = useState(item.jira?.issueKey ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<JiraMessage | null>(null);
  const [saved, setSaved] = useState(false);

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

  const changed = key.trim().toUpperCase() !== (link?.issueKey ?? '');
  return (
    <ModalDialog
      title={t.title}
      subtitle={<><span className="block break-words text-sm font-medium text-[#1a1917]">{item.title}</span><span className="block break-words">{item.diagramName} · {item.componentLabel} · {versionLabel}</span></>}
      closeLabel={t.close}
      onClose={onClose}
      busy={saving}
      widthClass="max-h-[85dvh] max-w-xl overflow-auto"
    >
      <div className="p-4 sm:p-5">
        {link && <div className="rounded-md border border-[#eeeae4] p-3 text-sm">
          <a href={link.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline">
            {link.issueKey}<ArrowUpRight size={14} aria-hidden />
          </a>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 break-words text-xs">
            <dt className="font-medium">{t.status}</dt><dd>{link.issueStatus}</dd>
            <dt className="font-medium">{t.syncedAt}</dt><dd><time dateTime={link.syncedAt}>{formatLocalDateTime(link.syncedAt, language, 'medium')}</time></dd>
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
      </div>
    </ModalDialog>
  );
}
