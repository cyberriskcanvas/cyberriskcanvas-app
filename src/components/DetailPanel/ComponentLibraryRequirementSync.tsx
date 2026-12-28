'use client';

import { useCallback, useEffect, useState } from 'react';
import { syncLibraryRequirements } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useDiagramStore } from '@/store/diagramStore';
import { requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';

type Preview = Extract<Awaited<ReturnType<typeof syncLibraryRequirements>>, { status: 'preview' }>;
const button = 'rounded border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#eeeae4] disabled:opacity-50';

export function ComponentLibraryRequirementSync({ diagramId, componentId, versionId, entryId, version, catalogueKey, onChange }: {
  diagramId: string; componentId: string; versionId: string; entryId: string; version: number; catalogueKey: string;
  onChange: (requirements: ProductSecurityRequirement[]) => void;
}) {
  const rootT = useComponentLibraryT();
  const t = rootT.requirementSync;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<'failed' | 'changed' | 'version-changed' | null>(null);
  const [saved, setSaved] = useState<number>();
  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(async () => {
    return syncLibraryRequirements({ diagramId, componentId, versionId, entryId, version });
  }, [diagramId, componentId, versionId, entryId, version]);

  useEffect(() => {
    let active = true;
    load().then((result) => {
      if (!active) return;
      if (result.status === 'preview') {
        setPreview(result);
        setChosen([]);
        setFeedback(null);
      } else {
        setPreview(null);
        setChosen([]);
        setFeedback(result.status === 'version-changed' ? 'version-changed' : 'failed');
      }
    }).catch(() => { if (active) setFeedback('failed'); });
    return () => { active = false; };
  }, [load, catalogueKey, reloadTick]);

  async function apply() {
    if (!preview || !chosen.length || working || useDiagramStore.getState().diagramId !== diagramId) return;
    setWorking(true);
    setFeedback(null);
    setSaved(undefined);
    try {
      const result = await syncLibraryRequirements({ diagramId, componentId, versionId, entryId, version,
        acceptance: { token: preview.token, selected: chosen } });
      if (result.status === 'applied') {
        if (useDiagramStore.getState().diagramId === diagramId) onChange(result.requirements);
        setSaved(result.fields);
        setChosen([]);
        return;
      }
      setFeedback(result.status === 'preview-changed' ? 'changed'
        : result.status === 'version-changed' ? 'version-changed' : 'failed');
      setChosen([]);
      setReloadTick((value) => value + 1);
    } catch { setFeedback('failed'); }
    finally { setWorking(false); }
  }

  if (!preview?.updates.length && !feedback && saved === undefined) return null;
  return <section className="space-y-2 border-t border-[#e5e1d8] pt-3">
    {preview && preview.updates.length > 0 && <>
      <h4 className="text-sm font-semibold">{t.title(preview.latest)}</h4>
      <p className="text-xs text-[#6b6460]">{t.hint}</p>
      <ul className="divide-y divide-[#eeeae4] rounded-md border border-[#e5e1d8] bg-white">
        {preview.updates.map((update) => {
          const canApply = update.fields.some(({ safe }) => safe);
          return <li key={update.id} className="space-y-2 px-2.5 py-2 text-xs">
            {canApply ? <label className="flex items-start gap-2 font-semibold">
              <input type="checkbox" className="mt-0.5 shrink-0" checked={chosen.includes(update.id)} disabled={working}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setChosen((current) => checked ? [...current, update.id] : current.filter((id) => id !== update.id));
                }} />
              <span className="break-words">{requirementCode(update.number)} · {update.title}</span>
            </label> : <p className="break-words font-semibold">{requirementCode(update.number)} · {update.title}</p>}
            {update.uses > 1 && <p className="text-[#6b6460]">{t.shared(update.uses)}</p>}
            {update.issues.map((issue) => <p key={issue} className="text-amber-900">{t.issues[issue]}</p>)}
            {update.fields.map((field) => <div key={field.field} className="space-y-1 rounded bg-[#faf9f7] px-2 py-1.5">
              <p className="font-medium">{t.fields[field.field]} · {t.from(field.baseVersion)}
                {!field.safe && <span className="text-amber-900"> · {t.conflict}</span>}
              </p>
              <dl className="grid gap-1 whitespace-pre-wrap break-words">
                {!field.safe && <div><dt className="inline font-medium">{t.previous} </dt><dd className="inline">{field.previous || '—'}</dd></div>}
                <div><dt className="inline font-medium">{t.current} </dt><dd className="inline">{field.local || '—'}</dd></div>
                <div><dt className="inline font-medium">{t.next} </dt><dd className="inline">{field.next || '—'}</dd></div>
              </dl>
            </div>)}
          </li>;
        })}
      </ul>
      {preview.updates.some(({ fields }) => fields.some(({ safe }) => safe)) &&
        <button type="button" className={button} disabled={working || !chosen.length} onClick={() => void apply()}>
          {working ? t.applying : t.apply}
        </button>}
    </>}
    {saved !== undefined && <p role="status" className="text-xs text-green-800">{t.saved(saved)}</p>}
    {feedback && <p role="alert" className="text-xs text-red-700">{feedback === 'version-changed' ? rootT['version-changed'] : t[feedback]}</p>}
  </section>;
}
