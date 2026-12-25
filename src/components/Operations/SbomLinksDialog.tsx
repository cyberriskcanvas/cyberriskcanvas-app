'use client';

import { useEffect, useRef, useState } from 'react';
import { Link2, Unlink2, X } from 'lucide-react';
import { saveSbomComponentLink } from '@/actions/sbomArchitecture';
import { useSbomArchitectureT } from '@/i18n/sbomArchitecture';
import { useDiagramStore } from '@/store/diagramStore';
import { cn } from '@/utils/cn';
import type { SbomArchitectureComponent } from '@/utils/sbomArchitecture';

export interface SbomLinkPackage { key: string; name: string; version?: string | null; missing?: boolean }

export function SbomLinksDialog({ entry, versionId, components, onClose, onSaved }: {
  entry: SbomLinkPackage;
  versionId: string;
  components: SbomArchitectureComponent[];
  onClose: () => void;
  onSaved: (component: SbomArchitectureComponent, keys: string[]) => void;
}) {
  const t = useSbomArchitectureT();
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const search = query.trim().toLocaleLowerCase();
  const available = components.filter((component) => (!entry.missing || component.keys.includes(entry.key))
    && [component.name, component.diagramName, component.zone ?? ''].some((value) => value.toLocaleLowerCase().includes(search)));

  useEffect(() => { ref.current?.showModal(); }, []);

  async function toggle(component: SbomArchitectureComponent) {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await saveSbomComponentLink({
        diagramId: component.diagramId, componentId: component.componentId, versionId,
        key: entry.key, linked: !component.keys.includes(entry.key),
      });
      if (result.status === 'saved') {
        const store = useDiagramStore.getState();
        if (store.diagramId === component.diagramId) store.updateNodeData(component.componentId, { sbomComponentKeys: result.keys });
        onSaved(component, result.keys);
      }
      setFeedback({ text: t[result.status], error: result.status !== 'saved' });
    } catch {
      setFeedback({ text: t.failed, error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} aria-label={t.editPackage(entry.name)} onCancel={(event) => {
      event.preventDefault();
      if (!saving) onClose();
    }} className="m-auto w-[min(94vw,42rem)] rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] shadow-xl backdrop:bg-black/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{t.edit}</h2>
          <p className="break-all text-sm text-[#6b6460]">{entry.name}{entry.version && ` · ${entry.version}`}</p>
        </div>
        <button type="button" aria-label={t.close} onClick={onClose} disabled={saving} className="rounded p-1 hover:bg-[#f4f1ec]">
          <X size={18} />
        </button>
      </div>
      <label className="mt-4 block text-sm font-medium">{t.search}
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          className="mt-1 block w-full rounded-md border border-[#ded9cf] px-2.5 py-1.5" />
      </label>
      {feedback && (
        <p role={feedback.error ? 'alert' : 'status'} className={cn('mt-3 text-sm', feedback.error ? 'text-red-700' : 'text-green-800')}>
          {feedback.text}
        </p>
      )}
      {!available.length && <p className="mt-4 text-sm text-[#6b6460]">{t.noComponents}</p>}
      {available.length > 0 && (
        <ul className="mt-3 max-h-[45vh] divide-y divide-[#eeeae4] overflow-auto">
          {available.map((component) => {
            const linked = component.keys.includes(entry.key);
            return (
              <li key={JSON.stringify([component.diagramId, component.componentId])} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <p className="text-sm font-medium">{component.name}</p>
                  <p className="text-xs text-[#6b6460]">
                    {[component.diagramName, component.zone, component.exposure && t.exposure[component.exposure]].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button type="button" onClick={() => void toggle(component)} disabled={saving}
                  className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50',
                    linked ? 'border-indigo-200 bg-indigo-50 text-indigo-800' : 'border-[#ded9cf] bg-white hover:bg-[#faf9f7]')}>
                  {linked ? <Unlink2 size={14} /> : <Link2 size={14} />}
                  {linked ? t.unlink : t.link}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </dialog>
  );
}
