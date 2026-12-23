'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getComponentLibraryOverview, getComponentLibraryVersion, listComponentLibrary, publishLibraryComponent } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { saveCanvasDiagram } from '@/services/saveCanvasDiagram';
import { useDiagramStore } from '@/store/diagramStore';
import { libraryName, libraryNameLimit, type ComponentLibraryEntrySummary, type ComponentLibrarySelection } from '@/utils/componentLibrary';
import { additionsThrough, libraryUsage } from '@/utils/componentLibraryUpdates';
import { libraryRevisionFloor } from '@/utils/componentLibraryRevisions';
import { ComponentLibraryUsages } from './ComponentLibraryUsages';
import { ComponentLibraryUpdate } from './ComponentLibraryUpdate';
import { ComponentLifecycleSummary } from '@/components/DetailPanel/ComponentLifecycleSummary';
import { formatSbomDeploymentKey } from '@/utils/sbomArchitecture';

const field = 'mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';
const primary = 'rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50';
const emptyEntries: ComponentLibraryEntrySummary[] = [];
type LibraryError = Exclude<Awaited<ReturnType<typeof publishLibraryComponent>>['status'], 'saved'> | 'failed';

function LibraryVersionDetails({ projectId, entryId, version }: { projectId: string; entryId: string; version: number }) {
  const t = useComponentLibraryT();
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof getComponentLibraryOverview>>>(null);
  useEffect(() => {
    let active = true;
    getComponentLibraryOverview(projectId, entryId, version).then((result) => { if (active) setSummary(result); }).catch(() => {});
    return () => { active = false; };
  }, [projectId, entryId, version]);
  if (!summary) return null;
  return <>
    {Object.keys(summary.lifecycle).length > 0 &&
      <div className="rounded-md bg-[#faf9f7] p-2.5"><ComponentLifecycleSummary lifecycle={summary.lifecycle} /></div>}
    {summary.requirements.length > 0 && <details className="rounded-md bg-[#faf9f7] p-2.5 text-sm">
      <summary className="cursor-pointer font-medium">{t.requirements.title} ({summary.requirements.length})</summary>
      <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-auto break-words pl-5 text-xs">
        {summary.requirements.map(({ id, title }) => <li key={id}>{title}</li>)}
      </ul>
    </details>}
    {summary.sbomReferences.length > 0 && <details className="rounded-md bg-[#faf9f7] p-2.5 text-sm">
      <summary className="cursor-pointer font-medium">{t.sbom.title} ({summary.sbomReferences.length})</summary>
      <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-auto break-all pl-5 font-mono text-xs">
        {summary.sbomReferences.map((key) => <li key={key}>{formatSbomDeploymentKey(key)}</li>)}
      </ul>
    </details>}
  </>;
}

export function ComponentLibraryDialog({ projectId, diagramId, versionId, onInsert, onClose }: {
  projectId: string; diagramId: string; versionId: string; onInsert: (selection: ComponentLibrarySelection) => void; onClose: () => void;
}) {
  const t = useComponentLibraryT();
  const source = useDiagramStore((state) => state.nodes.find(({ id }) => id === state.selectedNodeId));
  const component = source?.type === 'hardware' || source?.type === 'software' ? source : null;
  const pin = component && libraryUsage(component.data);
  const dialog = useRef<HTMLDialogElement>(null);
  const publishRequest = useRef<{ name: string; id: string } | null>(null);
  const heading = useId();
  const [entries, setEntries] = useState<ComponentLibraryEntrySummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [entryId, setEntryId] = useState(pin?.entryId ?? '');
  const [selectedVersion, setSelectedVersion] = useState<number>();
  const [destination, setDestination] = useState(component?.data.componentLibrary?.entryId ?? '');
  const [name, setName] = useState(() => (component?.data.label ?? '').slice(0, libraryNameLimit));
  const [working, setWorking] = useState<'publishing' | 'inserting' | null>(null);
  const [error, setError] = useState<LibraryError | null>(null);
  const [savedVersion, setSavedVersion] = useState<number>();
  const [showUsages, setShowUsages] = useState(false);
  const [usageRefresh, setUsageRefresh] = useState(0);

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    let listening = true;
    setLoadError(false);
    listComponentLibrary(projectId).then((result) => { if (listening) setEntries(result); })
      .catch(() => { if (listening) setLoadError(true); });
    return () => { listening = false; };
  }, [projectId, refresh]);

  const filtered = (entries ?? emptyEntries).filter((entry) => entry.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const selected = filtered.find(({ id }) => id === entryId) ?? filtered[0];
  const number = selected?.id === entryId && selected.versions.includes(selectedVersion ?? 0) ? selectedVersion : selected?.latestVersion;
  const compatible = (entries ?? emptyEntries).filter(({ nodeType }) => nodeType === component?.type);
  const publishingTo = compatible.find(({ id }) => id === destination);
  const updateEntry = compatible.find(({ id }) => id === pin?.entryId);

  async function insert() {
    if (!selected || !number || working) return;
    setError(null); setWorking('inserting');
    try {
      const selection = await getComponentLibraryVersion(projectId, selected.id, number);
      if (!selection || useDiagramStore.getState().diagramId !== diagramId) { setError('unavailable'); return; }
      onInsert(selection);
      dialog.current?.close();
    } catch { setError('unavailable'); }
    finally { setWorking(null); }
  }

  async function publish() {
    if (!component || !entries || loadError || working) return;
    setError(null); setSavedVersion(undefined); setWorking('publishing');
    try {
      await saveCanvasDiagram(diagramId);
      if (useDiagramStore.getState().diagramId !== diagramId) return;
      if (!publishingTo && publishRequest.current?.name !== name) publishRequest.current = { name, id: crypto.randomUUID() };
      const result = await publishLibraryComponent({ diagramId, versionId, componentId: component.id }, publishingTo
        ? { entryId: publishingTo.id, expectedVersion: publishingTo.latestVersion } : { name, requestId: publishRequest.current?.id ?? '' });
      if (result.status === 'saved') {
        publishRequest.current = null;
        setSavedVersion(result.version); setDestination(result.entryId); setEntryId(result.entryId);
        setSelectedVersion(result.version); setSearch(''); setRefresh((value) => value + 1);
      } else {
        setError(result.status);
        if (result.status === 'conflict') setRefresh((value) => value + 1);
      }
    } catch { setError('failed'); }
    finally { setWorking(null); }
  }

  return (
    <dialog ref={dialog} aria-labelledby={heading} onClose={onClose} onCancel={(event) => { if (working) event.preventDefault(); }}
      className="m-auto max-h-[85dvh] w-[min(94vw,36rem)] overflow-auto rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] shadow-xl backdrop:bg-black/40 sm:p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 id={heading} className="text-base font-semibold">{t.title}</h2>
        <button type="button" aria-label={t.close} disabled={!!working} onClick={() => dialog.current?.close()} className="rounded p-1 hover:bg-[#f4f1ec] disabled:opacity-50"><X size={18} /></button>
      </header>
      {!entries && !loadError && <p role="status" className="mt-3 text-sm text-[#6b6460]">{t.loading}</p>}
      {entries && entries.length > 0 && <div className="mt-3 space-y-3">
        <label className="block text-sm font-medium">{t.search}
          <input type="search" className={field} value={search} disabled={!!working} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {selected ? <>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <label className="min-w-0 text-sm font-medium">{t.component}
              <select className={field} value={selected.id} disabled={!!working} onChange={(event) => { setEntryId(event.target.value); setSelectedVersion(undefined); }}>
                {filtered.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-sm font-medium">{t.version}
              <select className={field} value={number} disabled={!!working} onChange={(event) => { setEntryId(selected.id); setSelectedVersion(Number(event.target.value)); }}>
                {selected.versions.map((version) => <option key={version} value={version}>v{version}</option>)}
              </select>
            </label>
          </div>
          {number !== undefined && <LibraryVersionDetails key={`${projectId}:${selected.id}:${number}`} projectId={projectId} entryId={selected.id} version={number} />}
          <button type="button" className={primary} disabled={!!working} onClick={() => void insert()}>{working === 'inserting' ? t.inserting : t.insert}</button>
          <details open={showUsages} className="border-t border-[#eeeae4] pt-3" onToggle={(event) => setShowUsages(event.currentTarget.open)}>
            <summary className="cursor-pointer text-sm font-medium">{t.usages}</summary>
            {showUsages && <ComponentLibraryUsages key={selected.id} entry={selected} projectId={projectId} refresh={usageRefresh + refresh}
              onNavigate={() => dialog.current?.close()} />}
          </details>
        </> : <p className="text-sm text-[#6b6460]">{t.noMatches}</p>}
      </div>}
      {entries?.length === 0 && <p className="mt-3 text-sm text-[#6b6460]">{t.empty}</p>}
      {loadError && <p role="alert" className="mt-3 text-sm text-red-700">{t.loadFailed}{' '}
        <button type="button" className="font-medium underline" onClick={() => setRefresh((value) => value + 1)}>{t.retry}</button>
      </p>}
      {component && pin && updateEntry && <ComponentLibraryUpdate key={component.id} entry={updateEntry} diagramId={diagramId} versionId={versionId}
        componentId={component.id} label={component.data.label} from={additionsThrough(pin)} original={pin.version} floor={libraryRevisionFloor(pin)}
        onApplied={() => setUsageRefresh((value) => value + 1)} />}
      <details className="mt-4 border-t border-[#eeeae4] pt-3">
        <summary className="cursor-pointer text-sm font-medium">{t.publishSection}</summary>
        {component ? <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void publish(); }}>
          <p className="break-words text-sm font-medium">{component.data.label}</p>
          <p className="text-xs text-[#6b6460]">{t.portable}</p>
          <p className="text-xs text-[#6b6460]">{t.requirements.publish}</p>
          <p className="text-xs text-[#6b6460]">{t.sbom.publish}</p>
          <fieldset disabled={!!working || !entries || loadError} className="space-y-3">
            <label className="block text-sm font-medium">{t.destination}
              <select className={field} value={publishingTo?.id ?? ''} onChange={(event) => setDestination(event.target.value)}>
                <option value="">{t.newEntry}</option>
                {compatible.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · v{entry.latestVersion}</option>)}
              </select>
            </label>
            {!publishingTo && <label className="block text-sm font-medium">{t.name}
              <input className={field} value={name} onChange={(event) => setName(event.target.value)} maxLength={libraryNameLimit} required />
            </label>}
            <button type="submit" disabled={!publishingTo && !libraryName(name)} className={primary}>{working === 'publishing' ? t.publishing : t.publish}</button>
          </fieldset>
        </form> : <p className="mt-2 text-sm text-[#6b6460]">{t.chooseSource}</p>}
      </details>
      {savedVersion !== undefined && <p role="status" className="mt-3 text-sm text-green-800">{t.saved(savedVersion)}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{t[error]}</p>}
    </dialog>
  );
}
