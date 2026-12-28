'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getComponentLibraryOverview, importLibraryRequirements } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useDiagramStore } from '@/store/diagramStore';
import { useProjectStore } from '@/store/projectStore';
import { matchesLibraryRequirement, requirementHasComponent, type LibraryRequirement } from '@/utils/componentLibraryRequirements';
import { requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { ComponentLibraryRequirementSync } from './ComponentLibraryRequirementSync';
import type { NodeData } from '@/types';

export function ComponentLibraryRequirements({ pin, nodeId, versionId, requirements, onChange }: {
  pin: NonNullable<NodeData['componentLibrary']>; nodeId: string; versionId: string;
  requirements: ProductSecurityRequirement[]; onChange: (requirements: ProductSecurityRequirement[]) => void;
}) {
  const t = useComponentLibraryT();
  const projectId = useProjectStore((state) => state.projectId);
  const diagramId = useDiagramStore((state) => state.diagramId);
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<LibraryRequirement[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [loadingError, setLoadingError] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<'failed' | 'links-limit' | 'version-changed'>();
  const [attached, setAttached] = useState<number>();
  const { entryId, version } = pin;

  useEffect(() => {
    if (!projectId || !open) return;
    let active = true;
    setLoadingError(false);
    getComponentLibraryOverview(projectId, entryId, version).then((result) => {
      if (!active) return;
      if (result) setTemplates(result.requirements);
      else setLoadingError(true);
    }).catch(() => { if (active) setLoadingError(true); });
    return () => { active = false; };
  }, [projectId, entryId, version, open]);

  const options = (templates ?? []).map((template) => {
    const existing = requirements.find(({ librarySource }) => matchesLibraryRequirement(librarySource, pin, template.id));
    const linked = !!diagramId && requirementHasComponent(existing?.librarySource, { diagramId, componentId: nodeId });
    return { template, existing, linked };
  });
  const selected = options.filter(({ template, existing, linked }) => !existing?.archived && !linked && chosen.includes(template.id));

  async function apply() {
    if (!diagramId || !selected.length || working) return;
    setWorking(true);
    setError(undefined);
    setAttached(undefined);
    try {
      if (useDiagramStore.getState().diagramId !== diagramId) return;
      const result = await importLibraryRequirements({ diagramId, componentId: nodeId, versionId, entryId, version,
        templateIds: selected.map(({ template }) => template.id) });
      if (result.status === 'saved') {
        if (useDiagramStore.getState().diagramId === diagramId) onChange(result.requirements);
        setChosen([]);
        setAttached(result.attached);
      } else setError(result.status === 'links-limit' || result.status === 'version-changed' ? result.status : 'failed');
    } catch { setError('failed'); }
    finally { setWorking(false); }
  }

  return (
    <details className="rounded-lg border border-[#e5e1d8] bg-[#faf9f7] px-3 py-2.5" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">{t.requirements.title}</summary>
      {open && <div className="mt-2 space-y-3">
        {loadingError ? <p role="alert" className="text-xs text-red-700">{t.requirements.failed}</p>
          : !templates && <p role="status" className="text-xs text-[#6b6460]">{t.requirements.loading}</p>}
        {!!options.length && <>
          <p className="text-xs text-[#6b6460]">{t.requirements.choose}</p>
          <ul className="divide-y divide-[#e5e1d8] rounded-md border border-[#e5e1d8] bg-white">
            {options.map(({ template, existing, linked }) => <li key={template.id} className="space-y-1 px-2.5 py-2 text-xs">
              <label className="flex gap-2">
                <input type="checkbox" className="mt-0.5 shrink-0 self-start" disabled={working || linked || existing?.archived}
                  checked={linked || chosen.includes(template.id)} onChange={(event) => {
                    const checked = event.target.checked;
                    setChosen((keys) => checked ? [...keys, template.id] : keys.filter((id) => id !== template.id));
                  }} />
                <span className="min-w-0 break-words font-medium">{template.title}</span>
              </label>
              <p className="whitespace-pre-wrap break-words pl-5 text-[#6b6460]">{template.acceptanceCriteria}</p>
              {existing && <p className="pl-5 text-[#6b6460]">{requirementCode(existing.number)}
                {existing.archived ? ` · ${t.requirements.archived}` : linked ? ` · ${t.requirements.linked}` : ''}
              </p>}
            </li>)}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded bg-indigo-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              disabled={working || !selected.length} onClick={() => void apply()}>{working ? t.requirements.adding : t.requirements.import}</button>
            {diagramId && options.some(({ existing }) => existing) && <Link href={`/diagram/${encodeURIComponent(diagramId)}?tab=assessment&view=requirements`}
              prefetch={false} className="text-xs text-indigo-800 underline">{t.requirements.open}</Link>}
          </div>
        </>}
        {(() => {
          if (!diagramId) return null;
          const synced = requirements.filter(({ librarySource }) => librarySource?.entryId === entryId &&
            requirementHasComponent(librarySource, { diagramId, componentId: nodeId }));
          if (!synced.length) return null;
          return <ComponentLibraryRequirementSync diagramId={diagramId} componentId={nodeId} versionId={versionId}
            entryId={entryId} version={version} onChange={onChange}
            catalogueKey={JSON.stringify(synced.map(({ id, revision }) => [id, revision]))} />;
        })()}
        {attached !== undefined && <p role="status" className="text-xs text-green-800">{t.requirements.added(attached)}</p>}
        {error && <p role="alert" className="text-xs text-red-700">
          {error === 'version-changed' ? t[error] : t.requirements[error]}
        </p>}
      </div>}
    </details>
  );
}
