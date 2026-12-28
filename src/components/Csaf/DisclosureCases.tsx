'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createDisclosure, listDisclosures, updateDisclosure } from '@/actions/disclosures';
import { useDisclosuresT } from '@/i18n/disclosures';
import { DISCLOSURE_EVENTS, DISCLOSURE_LIMITS, type DisclosureEventKind } from '@/lib/disclosure';
import { formatLocalDateTime } from '@/utils/dateFormat';
import { downloadBlob } from '@/utils/download';

type Workspace = Awaited<ReturnType<typeof listDisclosures>>;
type Case = Workspace['cases'][number];
type Feedback = 'invalid' | 'stale' | 'failed' | 'saved';
const field = 'w-full rounded-md border border-[#d4cfc8] bg-white px-2 py-1.5 text-sm';
const button = 'rounded-md border border-[#d4cfc8] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const primary = 'rounded-md bg-[#1a1714] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50';

function localInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function DetailsForm({ current, members, disabled, busy, onCancel, onSave }: {
  current?: Case; members: Workspace['members']; disabled: boolean; busy: boolean;
  onCancel?: () => void; onSave: (input: Record<string, FormDataEntryValue>) => void;
}) {
  const { t } = useDisclosuresT();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of ['receivedAt', 'dueAt']) {
      if (data[key]) {
        const parsed = new Date(String(data[key]));
        data[key] = Number.isFinite(parsed.getTime()) ? parsed.toISOString() : String(data[key]);
      }
    }
    onSave(data);
  }
  return <form onSubmit={submit}>
    <fieldset disabled={disabled || busy} className="grid gap-3 text-xs md:grid-cols-2">
      <label>{t.title}<input name="title" className={field} required maxLength={DISCLOSURE_LIMITS.title} defaultValue={current?.title} /></label>
      <label>{t.reporter}<input name="reporter" className={field} maxLength={DISCLOSURE_LIMITS.reporter} defaultValue={current?.reporter} /></label>
      <label className="md:col-span-2">{t.summary}<textarea name="summary" className={field} required rows={3} maxLength={DISCLOSURE_LIMITS.summary} defaultValue={current?.summary} /></label>
      <label>{t.affectedVersions}<input name="affectedVersions" className={field} maxLength={DISCLOSURE_LIMITS.affectedVersions} defaultValue={current?.affectedVersions} /></label>
      <label>{t.ownerId}<select name="ownerId" aria-label={t.ownerId} className={field} defaultValue={current?.ownerId ?? ''}>
        <option value="">{t.unassigned}</option>
        {current?.ownerId && !members.some(({ id }) => id === current.ownerId) && <option value={current.ownerId}>{t.formerOwner}</option>}
        {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>{t.receivedAt}<input type="datetime-local" name="receivedAt" className={field} required defaultValue={localInput(current?.receivedAt ?? new Date())} /></label>
      <label>{t.dueAt}<input type="datetime-local" name="dueAt" className={field} defaultValue={current?.dueAt ? localInput(current.dueAt) : ''} /></label>
      {!disabled && <div className="flex gap-2 md:col-span-2">
        <button className={primary}>{t.save}</button>
        {onCancel && <button className={button} type="button" onClick={onCancel}>{t.cancel}</button>}
      </div>}
    </fieldset>
  </form>;
}

export function DisclosureCases({ projectId }: { projectId: string }) {
  const { t, lang } = useDisclosuresT();
  const [workspace, setWorkspace] = useState<Workspace>();
  const [selected, setSelected] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [activity, setActivity] = useState<DisclosureEventKind>('escalation');
  const current = workspace?.cases.find(({ id }) => id === selected);
  const refresh = useCallback(async () => setWorkspace(await listDisclosures(projectId)), [projectId]);
  useEffect(() => { refresh().catch(() => setFeedback('failed')); }, [refresh]);

  async function save(change: 'details' | 'event', input: unknown) {
    setBusy(true);
    setFeedback(undefined);
    try {
      const result = creating ? await createDisclosure(projectId, input)
        : current && await updateDisclosure(projectId, current.id, current.revision, change, input);
      if (result?.status === 'saved') {
        if ('id' in result && typeof result.id === 'string') setSelected(result.id);
        setCreating(false);
        setActivity('escalation');
        await refresh();
      }
      setFeedback(result?.status ?? 'failed');
    } catch { setFeedback('failed'); }
    finally { setBusy(false); }
  }

  const fmt = (date: Date) => formatLocalDateTime(date, lang, 'medium');
  const label = (kind: string) => t.events[kind as DisclosureEventKind] ?? kind;

  function download(item: Case, projectName: string) {
    const ownerName = item.ownerId
      ? (workspace?.members.find(({ id }) => id === item.ownerId)?.name ?? t.formerOwner)
      : t.unassigned;
    const report = [
      projectName, item.title, item.id,
      `${t.receivedAt} — ${fmt(item.receivedAt)}`,
      ...(item.closedAt ? [`${t.closed} — ${fmt(item.closedAt)}`] : []),
      `${t.reporter} — ${item.reporter || '—'}`,
      `${t.ownerId} — ${ownerName}`,
      `${t.affectedVersions} — ${item.affectedVersions || '—'}`,
      item.summary,
      ...item.events.slice().reverse().map((entry) => [
        `${label(entry.kind)} · ${fmt(entry.createdAt)} · ${entry.author}`,
        entry.note, entry.lessons && `${t.lessons}\n${entry.lessons}`,
      ].filter(Boolean).join('\n')),
    ].join('\n\n');
    downloadBlob(new Blob([report], { type: 'text/plain;charset=utf-8' }), `psirt-${item.id}.txt`);
  }

  return <section className="space-y-3">
    {workspace && <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-xs">{t.select}
        <select className={field} aria-label={t.select} value={selected} disabled={busy || creating || !workspace.cases.length}
          onChange={(event) => { setSelected(event.target.value); setActivity('escalation'); setFeedback(undefined); }}>
          <option value="">{workspace.cases.length ? '—' : t.none}</option>
          {workspace.cases.map((item) => <option key={item.id} value={item.id}>
            {item.title} · {item.closedAt ? t.closed : item.dueAt && +item.dueAt < Date.now() ? t.overdue : t.open}
          </option>)}
        </select>
      </label>
      {workspace.canWrite && !creating && <button disabled={busy} className={button} onClick={() => { setCreating(true); setFeedback(undefined); }}>{t.newCase}</button>}
    </div>}
    {feedback && <div className="flex items-center gap-2 text-xs">
      <p role={feedback === 'saved' ? 'status' : 'alert'} className={feedback === 'saved' ? 'text-green-800' : 'text-red-700'}>{t[feedback]}</p>
      {(feedback === 'stale' || feedback === 'failed') && <button className={button} disabled={busy}
        onClick={() => { setBusy(true); refresh().then(() => setFeedback(undefined)).catch(() => setFeedback('failed')).finally(() => setBusy(false)); }}>{t.reload}</button>}
    </div>}
    {!workspace && !feedback && <p role="status" className="text-sm">{t.loading}</p>}
    {workspace && creating && <DetailsForm members={workspace.members} disabled={false} busy={busy} onSave={(input) => void save('details', input)}
      onCancel={() => { setCreating(false); setFeedback(undefined); }} />}
    {workspace && !creating && current && <div className="space-y-4 rounded-lg border border-[#e5e1d8] bg-[#faf9f7] p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <div className="min-w-0 break-words">
          <h3 className="font-semibold">{current.title}</h3>
          <p className="text-xs text-[#6b6460]">{current.closedAt ? t.closed : t.open}
            {!current.closedAt && current.dueAt && ` · ${+current.dueAt < Date.now() ? t.overdue : t.dueAt} · ${fmt(current.dueAt)}`}
          </p>
        </div>
        {current.closedAt && <button className={button} onClick={() => download(current, workspace.projectName)}>{t.download}</button>}
      </div>
      <details>
        <summary className="mb-2 cursor-pointer text-sm font-medium">{t.edit}</summary>
        <DetailsForm key={`${current.id}:${current.revision}`} current={current} members={workspace.members}
          disabled={!workspace.canWrite || !!current.closedAt} busy={busy || feedback === 'stale'} onSave={(input) => void save('details', input)} />
      </details>
      <div>
        <h4 className="text-sm font-medium">{t.timeline}</h4>
        <ol className="mt-1 divide-y divide-[#e5e1d8] text-xs">
          {current.events.map((entry) => <li key={entry.id} className="break-words py-2">
            <p className="font-medium">{label(entry.kind)} · {fmt(entry.createdAt)} · {entry.author}</p>
            <p className="whitespace-pre-wrap">{entry.note}</p>
            {entry.lessons && <p className="mt-1 whitespace-pre-wrap"><strong>{t.lessons} </strong>{entry.lessons}</p>}
          </li>)}
        </ol>
      </div>
      {workspace.canWrite && <details>
        <summary className="mb-2 cursor-pointer text-sm font-medium">{t.record}</summary>
        <form key={`${current.id}:${current.revision}`} onSubmit={(event) => {
          event.preventDefault();
          void save('event', Object.fromEntries(new FormData(event.currentTarget)));
        }}>
          <fieldset disabled={busy || feedback === 'stale'} className="grid gap-2 text-xs">
            <label>{t.activity}<select className={field} name="kind" aria-label={t.activity} value={current.closedAt ? 'reopen' : activity}
              onChange={(event) => setActivity(event.target.value as DisclosureEventKind)}>
              {DISCLOSURE_EVENTS.filter((kind) => current.closedAt ? kind === 'reopen' : kind !== 'reopen').map((kind) =>
                <option key={kind} value={kind}>{t.events[kind]}</option>)}
            </select></label>
            <label>{t.note}<textarea className={field} name="note" required rows={2} maxLength={DISCLOSURE_LIMITS.note} /></label>
            {!current.closedAt && activity === 'close' && <label>{t.lessons}<textarea className={field} name="lessons" rows={2} maxLength={DISCLOSURE_LIMITS.lessons} /></label>}
            <button className={`${primary} justify-self-start`}>{t.save}</button>
          </fieldset>
        </form>
      </details>}
    </div>}
  </section>;
}
