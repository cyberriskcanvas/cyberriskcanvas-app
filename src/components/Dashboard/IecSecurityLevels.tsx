'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { getIecSecurityLevels, saveIecSecurityLevel } from '@/actions/iecSecurityLevels';
import { useIecSecurityLevelsT } from '@/i18n/iecSecurityLevels';
import { useIecZoneGapsT } from '@/i18n/iecZoneGaps';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import type { IecFoundationalRequirement } from '@/utils/iecZoneGaps';
import { achievableIecLevels, iecLevels, iecLevelRationaleLimit, iecLevelUrlLimit, readIecLevelDraft,
  type IecAchievedLevel, type IecLevelScope } from '@/utils/iecSecurityLevels';

type Report = Awaited<ReturnType<typeof getIecSecurityLevels>>;
type Editing = { category: IecFoundationalRequirement; target: number; achieved: IecAchievedLevel | null; evidenceUrl: string; rationale: string; revision: string | null; basis: string };
type Feedback = Awaited<ReturnType<typeof saveIecSecurityLevel>> | 'failed';
const field = 'mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';
const button = 'rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const scopeKey = ({ scopeType, scopeId }: IecLevelScope) => JSON.stringify([scopeType, scopeId]);

export function IecSecurityLevels({ diagramId }: { diagramId: string }) {
  const { t, language } = useIecSecurityLevelsT();
  const z = useIecZoneGapsT();
  const { t: { archive } } = useMeasurePlanningT();
  const heading = useId();
  const evidenceId = useId();
  const targetField = useRef<HTMLSelectElement>(null);
  const [opened, setOpened] = useState(false);
  const [report, setReport] = useState<Report>(null);
  const [version, setVersion] = useState('');
  const [selection, setSelection] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!opened) return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    getIecSecurityLevels(diagramId, version || undefined).then((result) => {
      if (active) setReport(result);
    }).catch(() => {
      if (active) { setLoadError(true); setReport(null); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [diagramId, version, opened, refresh]);
  const selectedCategory = editing?.category;
  useEffect(() => { if (selectedCategory) targetField.current?.focus(); }, [selectedCategory]);

  const scope = report?.scopes.find((item) => scopeKey(item) === selection) ?? report?.scopes[0];
  const date = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium' });
  const frName = (category: IecFoundationalRequirement, index: number) => `FR ${index + 1} · ${z.categories[category]}`;
  const draft = readIecLevelDraft(editing);
  function update(patch: Partial<Editing>) { setEditing((current) => current && ({ ...current, ...patch })); }

  async function save() {
    if (!editing || !report?.version || !scope || !draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await saveIecSecurityLevel({ diagramId, versionId: report.version.id, scopeType: scope.scopeType, scopeId: scope.scopeId,
        basis: editing.basis, revision: editing.revision, category: editing.category, draft });
      setFeedback(result);
      if (result === 'saved' || result === 'conflict' || result === 'changed' || result === 'unavailable') {
        setEditing(null);
        setRefresh((value) => value + 1);
      }
    } catch { setFeedback('failed'); }
    finally { setSaving(false); }
  }

  return (
    <details aria-labelledby={heading} onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}
      className="space-y-3 rounded-xl border border-[#e5e1d8] bg-white p-4 sm:p-5">
      <summary id={heading} className="cursor-pointer text-sm font-semibold text-[#1a1917]">{t.title}</summary>
      <p className="text-xs text-[#6b6460]">{t.scope}</p>
      {report?.versions.length ? <div className="flex flex-wrap gap-3">
        <label className="min-w-0 max-w-full text-xs font-medium">{archive.version}
          <select className={field} disabled={saving || loading} value={version || report.version?.id || ''} onChange={(event) => {
            setVersion(event.target.value); setSelection(''); setEditing(null); setFeedback(null); setLoading(true);
          }}>
            {!report.version && !version && <option value="" disabled>{archive.unavailable}</option>}
            {report.versions.map((item) => <option key={item.id} value={item.id}>
              {item.status === 'frozen' ? archive.release(item.number, item.label) : archive.working(item.number)}
            </option>)}
          </select>
        </label>
        {scope && <label className="min-w-0 max-w-full text-xs font-medium">{t.subject}
          <select className={field} disabled={saving || loading} value={scopeKey(scope)} onChange={(event) => {
            setSelection(event.target.value); setEditing(null); setFeedback(null);
          }}>
            {report.scopes.map((item) => <option key={scopeKey(item)} value={scopeKey(item)}>{t[item.scopeType](item.label)}</option>)}
          </select>
        </label>}
      </div> : null}
      {loading && <p role="status" className="text-sm text-[#6b6460]">{t.loading}</p>}
      {!loading && loadError && <p role="alert" className="text-sm text-red-700">{t.loadFailed}{' '}
        <button type="button" className="font-medium underline" onClick={() => setRefresh((value) => value + 1)}>{t.retry}</button>
      </p>}
      {!loading && opened && !loadError && !scope && <p className="text-sm text-[#6b6460]">{report?.version ? t.empty : archive.unavailable}</p>}
      {scope && !loading && <div className="overflow-x-auto rounded-md border border-[#eeeae4]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#faf9f7] text-xs"><tr>
            {[t.category, t.target, t.achieved, t.gap, ...(report?.canEdit ? [t.action] : [])].map((label) => <th key={label} scope="col" className="px-2.5 py-2">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-[#eeeae4]">
            {scope.rows.map(({ category, basis, record }, index) => {
              const name = frName(category, index);
              const gap = record?.achieved != null && !record.stale ? Math.max(0, record.target - record.achieved) : null;
              return <tr key={category} className="align-top">
                <th scope="row" className="px-2.5 py-2 font-medium">{name}</th>
                <td className="whitespace-nowrap px-2.5 py-2">{record ? `SL-${record.target}` : '—'}</td>
                <td className="px-2.5 py-2">{record?.achieved != null ? <details>
                  <summary className="cursor-pointer"><span className="whitespace-nowrap">SL-{record.achieved}</span>
                    {record.stale && <span className="block text-xs text-amber-900">{t.review}</span>}
                  </summary>
                  <p className="mt-1 break-words text-xs text-[#6b6460]">{t.who(record.assessorName)} · {date.format(new Date(record.assessedAt))}</p>
                  <p className="whitespace-pre-wrap break-words text-xs">{record.rationale}</p>
                  {record.evidenceUrl && <a href={record.evidenceUrl} target="_blank" rel="noreferrer" className="text-xs font-medium text-indigo-700 underline">{t.evidence}</a>}
                </details> : <span className="text-xs text-[#6b6460]">{t.unset}</span>}</td>
                <td className="px-2.5 py-2 tabular-nums">{gap ?? '—'}</td>
                {report?.canEdit && <td className="px-2.5 py-2">
                  <button type="button" disabled={saving} className="whitespace-nowrap text-xs font-medium text-indigo-700 underline"
                    aria-label={t.edit(name)} onClick={() => {
                      setFeedback(null);
                      setEditing({ category, basis, revision: record?.revision ?? null, target: record?.target ?? scope.suggestedTarget ?? 1,
                        achieved: record?.achieved ?? null, evidenceUrl: record?.evidenceUrl ?? '', rationale: record?.rationale ?? '' });
                    }}>{t.edit(`FR ${index + 1}`)}</button>
                </td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
      {editing && scope && !loading && <form className="rounded-md border border-[#ded9cf] p-3" onSubmit={(event) => { event.preventDefault(); if (!saving) void save(); }}>
        <h4 className="mb-2 text-sm font-semibold">{t.assessment(frName(editing.category, scope.rows.findIndex(({ category }) => category === editing.category)))}</h4>
        <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium">{t.target}
            <select ref={targetField} className={field} value={editing.target} onChange={(event) => update({ target: Number(event.target.value) })}>
              {iecLevels.map((level) => <option key={level} value={level}>SL-{level}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium">{t.achieved}
            <select className={field} value={editing.achieved ?? ''} onChange={(event) => update({ achieved: achievableIecLevels.find((level) => String(level) === event.target.value) ?? null })}>
              <option value="">{t.unset}</option>
              {achievableIecLevels.map((level) => <option key={level} value={level}>SL-{level}</option>)}
            </select>
          </label>
          {editing.achieved !== null && <>
            <div className="break-words text-xs">
              <label htmlFor={evidenceId} className="font-medium">{t.evidenceUrl}</label>
              <input id={evidenceId} aria-describedby={`${evidenceId}-help`} className={field} type="url" maxLength={iecLevelUrlLimit}
                value={editing.evidenceUrl} required onChange={(event) => update({ evidenceUrl: event.target.value })} />
              <p id={`${evidenceId}-help`} className="mt-1 text-[#6b6460]">{t.evidenceHelp}</p>
            </div>
            <label className="text-xs font-medium">{t.rationale}
              <textarea className={field} rows={2} maxLength={iecLevelRationaleLimit} value={editing.rationale} required onChange={(event) => update({ rationale: event.target.value })} />
            </label>
          </>}
        </fieldset>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="submit" disabled={saving || !draft} className="rounded-md bg-indigo-700 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50">
            {saving ? t.saving : t.save}
          </button>
          <button type="button" disabled={saving} className={button} onClick={() => setEditing(null)}>{t.cancel}</button>
        </div>
      </form>}
      {feedback && <p role={feedback === 'saved' ? 'status' : 'alert'} className={`text-sm ${feedback === 'saved' ? 'text-green-800' : 'text-red-700'}`}>{t[feedback]}</p>}
    </details>
  );
}
