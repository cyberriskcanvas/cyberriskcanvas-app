'use client';

import { useState } from 'react';
import { Link2, Unlink2 } from 'lucide-react';
import { saveSbomComponentLink } from '@/actions/sbomArchitecture';
import { ModalDialog } from '@/components/ui/ModalDialog';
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
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const search = query.trim().toLocaleLowerCase();
  const available = components.filter((component) => (!entry.missing || component.keys.includes(entry.key))
    && [component.name, component.diagramName, component.zone ?? ''].some((value) => value.toLocaleLowerCase().includes(search)));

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
    <ModalDialog
      title={t.edit}
      subtitle={<span className="break-all text-sm">{entry.name}{entry.version && ` · ${entry.version}`}</span>}
      closeLabel={t.close}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-2xl"
    >
      <div className="p-4">
        <label className="block text-sm font-medium">{t.search}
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
      </div>
    </ModalDialog>
  );
}
