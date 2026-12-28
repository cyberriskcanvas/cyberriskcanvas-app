'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getLibrarySbomReferences, linkLibrarySbomReferences } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useSbomArchitectureT } from '@/i18n/sbomArchitecture';
import { useDiagramStore } from '@/store/diagramStore';
import { useProjectStore } from '@/store/projectStore';
import { formatSbomDeploymentKey } from '@/utils/sbomArchitecture';

export function ComponentLibrarySbom({ entryId, original, versionId, nodeId, linkedKeys }: {
  entryId: string; original: number; versionId: string; nodeId: string; linkedKeys: string[];
}) {
  const t = useComponentLibraryT();
  const sbom = useSbomArchitectureT();
  const projectId = useProjectStore((state) => state.projectId);
  const diagramId = useDiagramStore((state) => state.diagramId);
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(original);
  const [versions, setVersions] = useState([original]);
  const [items, setItems] = useState<{ references: string[]; present: string[] }>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [loadingError, setLoadingError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  useEffect(() => {
    if (!projectId || !open) return;
    let active = true;
    setLoadingError(false);
    setItems(undefined);
    getLibrarySbomReferences({ projectId, versionId, entryId, original, version }).then((result) => {
      if (!active) return;
      if (!result) { setLoadingError(true); return; }
      setVersions(result.versions);
      setItems(result);
    }).catch(() => { if (active) setLoadingError(true); });
    return () => { active = false; };
  }, [projectId, versionId, entryId, original, version, open, refresh]);

  const linked = new Set(linkedKeys);
  const present = new Set(items?.present);
  const selected = chosen.filter((key) => present.has(key) && !linked.has(key));

  async function apply() {
    if (!diagramId || !selected.length || working) return;
    setWorking(true);
    setFeedback(undefined);
    try {
      const result = await linkLibrarySbomReferences({ diagramId, componentId: nodeId, versionId, entryId, version, references: selected });
      if (result.status === 'saved') {
        const store = useDiagramStore.getState();
        if (store.diagramId === diagramId) store.updateNodeData(nodeId, { sbomComponentKeys: result.keys });
        setChosen([]);
        setFeedback({ text: result.added > 0 ? t.sbom.linked(result.added) : t.sbom.unchanged, error: false });
      } else if (result.status === 'package-missing') {
        setFeedback({ text: t.sbom[result.status], error: true });
        setRefresh((value) => value + 1);
      } else {
        setFeedback({ text: result.status === 'version-changed' ? t[result.status] : t.sbom.failed, error: true });
      }
    } catch { setFeedback({ text: t.sbom.failed, error: true }); }
    finally { setWorking(false); }
  }

  return (
    <details className="rounded-lg border border-[#e5e1d8] bg-[#faf9f7] px-3 py-2.5" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">{t.sbom.title}</summary>
      {open && <div className="mt-2 space-y-3">
        {versions.length > 1 && <label className="block text-xs font-medium">{t.version}
          <select className="mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm" value={version} disabled={working}
            onChange={(event) => { setItems(undefined); setChosen([]); setFeedback(undefined); setVersion(Number(event.target.value)); }}>
            {versions.map((number) => <option key={number} value={number}>v{number}</option>)}
          </select>
        </label>}
        {loadingError ? <p role="alert" className="text-xs text-red-700">{t.sbom.failed}{' '}
          <button type="button" className="underline" onClick={() => setRefresh((value) => value + 1)}>{t.retry}</button>
        </p> : !items && <p role="status" className="text-xs text-[#6b6460]">{t.loading}</p>}
        {items && (items.references.length > 0 ? <>
          <p className="text-xs text-[#6b6460]">{t.sbom.choose}</p>
          <ul className="max-h-64 divide-y divide-[#e5e1d8] overflow-auto rounded-md border border-[#e5e1d8] bg-white">
            {items.references.map((key) => <li key={key} className="space-y-1 px-2.5 py-2 text-xs">
              <label className="flex gap-2">
                <input type="checkbox" className="mt-0.5 shrink-0 self-start" disabled={!present.has(key) || linked.has(key) || working}
                  checked={linked.has(key) || (present.has(key) && chosen.includes(key))} onChange={(event) => {
                    const checked = event.target.checked;
                    setChosen((keys) => checked ? [...keys, key] : keys.filter((value) => value !== key));
                  }} />
                <span className="min-w-0 break-all font-mono">{formatSbomDeploymentKey(key)}</span>
              </label>
              {!present.has(key) && <p className="pl-5 text-amber-900">{t.sbom.missing}</p>}
              {linked.has(key) && <p className="pl-5 text-[#6b6460]">{sbom.linked}</p>}
            </li>)}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded bg-indigo-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              disabled={working || !selected.length} onClick={() => void apply()}>{working ? t.sbom.linking : t.sbom.link}</button>
            {diagramId && <Link href={`/diagram/${encodeURIComponent(diagramId)}?tab=operations`} prefetch={false}
              className="text-xs text-indigo-800 underline">{t.sbom.open}</Link>}
          </div>
        </> : <p className="text-xs text-[#6b6460]">{t.sbom.empty}</p>)}
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-xs text-red-700' : 'text-xs text-green-800'}>{feedback.text}</p>}
      </div>}
    </details>
  );
}
