'use client';

import { useState } from 'react';
import { saveComponentLifecycle } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useDiagramStore } from '@/store/diagramStore';
import type { ComponentLifecycle, NodeData } from '@/types';
import { componentLifecycleRevision, lifecycleFields, lifecycleSourceMaxLength, manufacturerMaxLength, readComponentLifecycle } from '@/utils/componentLifecycle';
import { preserveLibraryUpdates } from '@/utils/componentLibraryUpdates';
import { ComponentLifecycleSummary } from './ComponentLifecycleSummary';

export function ComponentLifecycleEditor({ data, nodeId, versionId }: { data: NodeData; nodeId: string; versionId: string | null }) {
  const t = useComponentLibraryT();
  const diagramId = useDiagramStore((state) => state.diagramId);
  const lifecycle = readComponentLifecycle(data.componentLifecycle);
  const hasDetails = Object.keys(lifecycle).length > 0;
  const [draft, setDraft] = useState<{ lifecycle: ComponentLifecycle; revision: number }>();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'saved' | 'conflict' | 'invalid' | 'failed'>();

  function edit() {
    setDraft({ lifecycle, revision: componentLifecycleRevision(data) });
    setStatus(undefined);
  }

  async function save() {
    if (!diagramId || !versionId || !draft || saving) return;
    setStatus(undefined);
    setSaving(true);
    try {
      const result = await saveComponentLifecycle({ diagramId, versionId, componentId: nodeId,
        expectedRevision: draft.revision, lifecycle: draft.lifecycle });
      if ('updates' in result) {
        const store = useDiagramStore.getState();
        const node = store.diagramId === diagramId && store.nodes.find(({ id }) => id === nodeId);
        if (node) store.updateNodeData(nodeId, preserveLibraryUpdates(node.data, result.updates));
      }
      if (result.status === 'saved') setDraft(undefined);
      setStatus(result.status === 'missing' || result.status === 'version-changed' ? 'failed' : result.status);
    } catch { setStatus('failed'); }
    finally { setSaving(false); }
  }

  if (!hasDetails && !versionId) return null;
  return (
    <details className="rounded-lg border border-[#e5e1d8] bg-[#faf9f7] px-3 py-2.5">
      <summary className="cursor-pointer break-words text-sm font-medium">{t.lifecycle.title}{lifecycle.manufacturer && ` · ${lifecycle.manufacturer}`}</summary>
      <div className="mt-2 space-y-3">
        {draft && versionId ? <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={saving} className="space-y-2">
            {lifecycleFields.map((field) => <label key={field} className="block text-xs font-medium text-[#6b6460]">
              {t.fields[field]}
              <input type={field === 'manufacturer' ? 'text' : field === 'lifecycleSource' ? 'url' : 'date'}
                maxLength={field === 'manufacturer' ? manufacturerMaxLength : field === 'lifecycleSource' ? lifecycleSourceMaxLength : undefined}
                className="mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm text-[#1a1917]"
                value={draft.lifecycle[field] ?? ''}
                onChange={(event) => {
                  const value = event.target.value;
                  setDraft((current) => current && ({ ...current, lifecycle: { ...current.lifecycle, [field]: value } }));
                }} />
            </label>)}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={status === 'conflict'} className="rounded bg-indigo-700 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-50">{t.lifecycle.save}</button>
              {status === 'conflict' && <button type="button" className="text-xs underline" onClick={edit}>{t.lifecycle.reload}</button>}
              <button type="button" className="text-xs underline" onClick={() => { setDraft(undefined); setStatus(undefined); }}>{t.lifecycle.cancel}</button>
            </div>
          </fieldset>
        </form> : <>
          {hasDetails ? <ComponentLifecycleSummary lifecycle={lifecycle} /> : <p className="text-xs text-[#6b6460]">{t.lifecycle.empty}</p>}
          {versionId && <button type="button" className="text-xs font-medium text-indigo-800 underline" onClick={edit}>{t.lifecycle.edit}</button>}
        </>}
        {status && <p role={status === 'saved' ? 'status' : 'alert'} className={status === 'saved' ? 'text-xs text-green-800' : 'text-xs text-red-700'}>{t.lifecycle[status]}</p>}
      </div>
    </details>
  );
}
