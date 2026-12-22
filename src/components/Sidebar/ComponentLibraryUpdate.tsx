'use client';

import { useState } from 'react';
import { reviewLibraryUpdate } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { saveCanvasDiagram } from '@/services/saveCanvasDiagram';
import { useDiagramStore } from '@/store/diagramStore';
import { preserveLibraryUpdates, type LibraryFieldChange, type LibraryUpdateDifference } from '@/utils/componentLibraryUpdates';
import { libraryRevisionImpact } from '@/utils/componentLibraryRevisions';
import type { ComponentLibraryEntrySummary } from '@/utils/componentLibrary';

type Preview = Extract<Awaited<ReturnType<typeof reviewLibraryUpdate>>, { status: 'preview' }>;

export function ComponentLibraryUpdate({ entry, diagramId, versionId, componentId, label, from, original, floor, onApplied }: {
  entry: ComponentLibraryEntrySummary; diagramId: string; versionId: string; componentId: string; label: string;
  from: number; original: number; floor: number; onApplied: () => void;
}) {
  const t = useComponentLibraryT();
  const [picked, setPicked] = useState<number>();
  const [preview, setPreview] = useState<Preview>();
  const [working, setWorking] = useState<'preview' | 'apply'>();
  const [feedback, setFeedback] = useState<'failed' | 'conflict'>();
  const [applied, setApplied] = useState<{ version: number; mode: 'additions' | 'revisions' }>();
  const [chosen, setChosen] = useState<string[]>([]);
  const data = useDiagramStore((store) => store.nodes.find(({ id }) => id === componentId)?.data);
  const versions = entry.versions.filter((version) => version >= floor && version > original);
  const selected = picked && versions.includes(picked) ? picked : versions[0];
  const shown = preview?.from === from && preview.to === selected ? preview : undefined;
  const newEntries = shown?.comparison.differences.filter(({ kind }) => kind === 'new') ?? [];
  const needsReview = shown?.comparison.differences.filter(({ kind }) => kind !== 'new') ?? [];
  const selectedRevisions = shown?.revisions.filter(({ key }) => chosen.includes(key)) ?? [];
  const impact = data && shown ? libraryRevisionImpact(data, selectedRevisions, shown.to, 0) : [];

  async function review(expected?: string, selectedChanges?: string[]) {
    if (!selected || working) return;
    setWorking(expected ? 'apply' : 'preview');
    setFeedback(undefined);
    setApplied(undefined);
    try {
      if (!expected) await saveCanvasDiagram(diagramId);
      if (useDiagramStore.getState().diagramId !== diagramId) return;
      const result = await reviewLibraryUpdate({ diagramId, versionId, componentId, version: selected, expected, selected: selectedChanges });
      if (result.status === 'preview') {
        setPreview(result);
        setChosen([]);
      } else if (result.status === 'applied') {
        const store = useDiagramStore.getState();
        const node = store.diagramId === diagramId && store.nodes.find(({ id }) => id === componentId);
        if (node) store.updateNodeData(componentId, preserveLibraryUpdates(node.data, result.additions));
        setApplied({ version: result.version, mode: result.mode });
        setPreview(undefined);
        onApplied();
      } else {
        setPreview(undefined);
        setFeedback(result.status === 'preview-changed' || result.status === 'up-to-date' ? 'conflict' : 'failed');
      }
    } catch { setFeedback('failed'); }
    finally { setWorking(undefined); }
  }

  function fieldList(fields: LibraryFieldChange[]) {
    return <dl className="my-1 space-y-2 border-l border-[#ded9cf] pl-2 text-xs">
      {fields.map(({ field, before, after, local }) => <div key={field}>
        <dt className="font-medium">{t.fields[field]}</dt>
        <dd className="grid gap-1 sm:grid-cols-2">
          <div className="whitespace-pre-wrap break-words"><span className="text-[#6b6460]">{t.previous} · </span>{before || t.emptyValue}</div>
          <div className="whitespace-pre-wrap break-words"><span className="text-[#6b6460]">{t.next} · </span>{after || t.emptyValue}</div>
          {local !== undefined && <div className="whitespace-pre-wrap break-words sm:col-span-2">
            <span className="text-[#6b6460]">{t.productValue} · </span>{local || t.emptyValue}
          </div>}
        </dd>
      </div>)}
    </dl>;
  }

  function differences(rows: LibraryUpdateDifference[]) {
    return rows.map(({ collection, id, kind, title, fields }) => {
      const label = <>{t.collection[collection]} · {title}{kind !== 'new' && <span className="text-[#6b6460]"> · {t.changes[kind]}</span>}</>;
      return <li key={JSON.stringify([collection, id, kind])} className="break-words">
        {fields?.length ? <details>
          <summary className="cursor-pointer">{label}</summary>
          {fieldList(fields)}
        </details> : label}
      </li>;
    });
  }

  if (!versions.length && !applied && !feedback && !working) return null;
  return (
    <details className="mt-4 border-t border-[#eeeae4] pt-3">
      <summary className="cursor-pointer text-sm font-medium">{t.updates}</summary>
      <p className="mt-2 break-words text-sm">{label}</p>
      {selected && <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="min-w-0 text-sm font-medium">{t.updateVersion}
          <select className="mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5" value={selected}
            disabled={!!working} onChange={(event) => { setPicked(Number(event.target.value)); setPreview(undefined); setFeedback(undefined); }}>
            {versions.map((version) => <option key={version} value={version}>v{version}</option>)}
          </select>
        </label>
        <button type="button" className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50"
          disabled={!!working} onClick={() => void review()}>{working === 'preview' ? t.previewLoading : t.preview}</button>
      </div>}
      {shown && <div className="mt-3 space-y-3 rounded-lg bg-[#f7f5f1] p-3 text-sm">
        <p className="font-medium">{shown.from === shown.to ? t.usedVersion(shown.to) : t.previewRange(shown.from, shown.to)}</p>
        {newEntries.length > 0 && <div>
          <p className="font-medium">{t.newEntries}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{differences(newEntries)}</ul>
        </div>}
        {shown.revisions.length > 0 && <div className="space-y-2">
          <p className="font-medium">{t.selectRevisions}</p>
          <p className="text-xs text-[#6b6460]">{t.revisionNote}</p>
          {shown.revisions.map(({ key, collection, title, fields }) => <div key={key} className="rounded border border-[#ded9cf] bg-white p-2">
            <label className="flex items-start gap-2 break-words">
              <input type="checkbox" className="mt-1" checked={chosen.includes(key)} disabled={!!working}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setChosen((keys) => checked ? [...keys, key] : keys.filter((value) => value !== key));
                }} />
              <span>{collection === 'componentLifecycle' ? t.fields[fields[0].field] : `${t.collection[collection]} · ${title}`}</span>
            </label>
            <details className="ml-5 mt-1">
              <summary className="cursor-pointer text-xs">{t.fieldValues}</summary>
              {fieldList(fields)}
            </details>
          </div>)}
          {impact.length > 0 && <p className="text-xs text-amber-900">{t.impactSummary(
            impact.filter(({ kind }) => kind === 'risk').length, impact.filter(({ kind }) => kind === 'measure').length,
            impact.filter(({ kind }) => kind === 'test').length)}</p>}
          <button type="button" className="rounded-md bg-indigo-700 px-3 py-1.5 font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
            disabled={!!working || !selectedRevisions.length} onClick={() => void review(shown.token, selectedRevisions.map(({ key }) => key))}>
            {working === 'apply' ? t.applying : t.applyRevisions}
          </button>
        </div>}
        {(needsReview.length > 0 || shown.comparison.metadata.length > 0) && <div>
          <p className="font-medium">{t.manualChanges}</p>
          {shown.comparison.metadata.length > 0 && fieldList(shown.comparison.metadata)}
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {differences(needsReview)}
          </ul>
        </div>}
        {newEntries.length > 0 ? <>
          <p className="text-xs text-[#6b6460]">{t.updateNote}</p>
          <button type="button" className="rounded-md bg-indigo-700 px-3 py-1.5 font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
            disabled={!!working} onClick={() => void review(shown.token)}>{working === 'apply' ? t.applying : t.apply}</button>
        </> : !shown.revisions.length && <p>{needsReview.length || shown.comparison.metadata.length ? t.noNew : t.noDelta}</p>}
      </div>}
      {applied && <p role="status" className="mt-2 text-sm text-green-800">
        {applied.mode === 'additions' ? t.applied(applied.version) : t.revisionsApplied(applied.version)}
      </p>}
      {feedback && <p role="alert" className="mt-2 text-sm text-red-700">{feedback === 'conflict' ? t.updateConflict : t.previewFailed}</p>}
    </details>
  );
}
