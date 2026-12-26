'use client';

import { useMemo, useState } from 'react';
import { saveIecConduit } from '@/actions/iecConduits';
import { getRequirementsForSL, type SLLevel } from '@/data/iec62443';
import { useIecConduitsT } from '@/i18n/iecConduits';
import { useDiagramStore } from '@/store/diagramStore';
import type { DiagramEdge, DiagramNode, IecConduitControl, IecConduitDraft } from '@/types';
import {
  conduitContexts, conduitExclusionLimit, conduitLevels, conduitTestKey, emptyConduitDraft, readIecConduitDraft,
} from '@/utils/iecConduits';

const field = 'mt-1 w-full min-w-0 rounded border border-[#ded9cf] bg-white px-2 py-1.5 text-sm';
const button = 'rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const excluded = 'excluded';
type ErrorStatus = Exclude<Awaited<ReturnType<typeof saveIecConduit>>['status'], 'saved'> | 'failed';

export function IecConduitEditor({ edge, nodes, versionId }: { edge: DiagramEdge; nodes: DiagramNode[]; versionId: string | null }) {
  const t = useIecConduitsT();
  const diagramId = useDiagramStore((state) => state.diagramId);
  const updateEdgeData = useDiagramStore((state) => state.updateEdgeData);
  const [context] = useMemo(() => conduitContexts(nodes, [edge]), [nodes, edge]);
  const [editing, setEditing] = useState<{ draft: IecConduitDraft; revision: number; basis: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ErrorStatus | null>(null);
  const [saved, setSaved] = useState(false);
  if (!context) return null;
  const { assessment, tests, basis } = context;
  const requirements = editing?.draft.target ? getRequirementsForSL(editing.draft.target, '3-3') : [];
  const byRequirement = new Map(editing?.draft.controls.map((control) => [control.requirementId, control]));

  function setTarget(target: SLLevel | null) {
    const allowed = new Set(target ? getRequirementsForSL(target, '3-3').map(({ id }) => id) : []);
    setEditing((current) => current && ({ ...current, draft: { target, controls: current.draft.controls.filter(({ requirementId }) => allowed.has(requirementId)) } }));
  }

  function setControl(requirementId: string, value: IecConduitControl | null) {
    setEditing((current) => current && ({ ...current, draft: { ...current.draft,
      controls: [...current.draft.controls.filter((control) => control.requirementId !== requirementId), ...(value ? [value] : [])],
    } }));
  }

  async function save() {
    if (!diagramId || !versionId || !editing) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveIecConduit({ diagramId, versionId, edgeId: edge.id,
        expectedRevision: editing.revision, expectedBasis: editing.basis, draft: editing.draft });
      if (useDiagramStore.getState().diagramId !== diagramId) return;
      if (result.status === 'saved' || result.status === 'conflict') {
        const current = useDiagramStore.getState().edges.find(({ id }) => id === edge.id);
        if (current && (current.data?.iecConduit?.revision ?? 0) <= (result.assessment?.revision ?? 0)) {
          updateEdgeData(edge.id, { iecConduit: result.assessment ?? undefined });
        }
        setEditing(null);
      }
      if (result.status === 'saved') setSaved(true);
      else setError(result.status);
    } catch { setError('failed'); }
    finally { setSaving(false); }
  }

  return (
    <details className="mx-4 mb-4 rounded-lg border border-[#e5e1d8] p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t.editor}</summary>
      <p className="mt-2 text-xs text-[#6b6460]">{assessment?.target ? `${t.target} · SL-${assessment.target}` : t.noTarget}</p>
      {assessment?.target && assessment.basis !== basis && <p className="mt-2 text-xs text-amber-800">{t.needsReview}</p>}
      {versionId && !editing && <button type="button" className={`mt-2 ${button}`} onClick={() => {
        setEditing({ draft: assessment ?? emptyConduitDraft, revision: assessment?.revision ?? 0, basis });
        setError(null); setSaved(false);
      }}>{t.edit}</button>}
      {editing && <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); if (!saving) void save(); }}>
        <fieldset disabled={saving} className="space-y-3">
          <label className="block text-xs font-medium">{t.target}
            <select className={field} value={editing.draft.target ?? ''} onChange={(event) => setTarget(conduitLevels.find((level) => String(level) === event.target.value) ?? null)}>
              <option value="">{t.noTarget}</option>
              {conduitLevels.map((level) => <option key={level} value={level}>SL-{level}</option>)}
            </select>
          </label>
          {requirements.map(({ id, title }) => {
            const control = byRequirement.get(id);
            const value = control?.kind === 'test' ? conduitTestKey(control.componentId, control.testId) : control?.kind === 'excluded' ? excluded : '';
            return <div key={id} className="space-y-2 border-t border-[#eeeae4] pt-2">
              <label className="block break-words text-xs font-medium">{id} · {title}
                <select aria-label={`${id} · ${t.test}`} className={field} value={value} onChange={(event) => {
                  const next = event.target.value;
                  const test = tests.find(({ key }) => key === next);
                  setControl(id, next === excluded ? { requirementId: id, kind: excluded, reason: '' }
                    : test ? { requirementId: id, kind: 'test', componentId: test.componentId, testId: test.test.id } : null);
                }}>
                  <option value="">{t.unassigned}</option>
                  <option value={excluded}>{t.exclude}</option>
                  {control?.kind === 'test' && !tests.some(({ key }) => key === value) && <option value={value}>{t.missingTest}</option>}
                  {tests.map(({ key, label, test }) => <option key={key} value={key}>{label} · {test.title}</option>)}
                </select>
              </label>
              {control?.kind === 'excluded' && <label className="block text-xs font-medium">{t.reason}
                <textarea className={field} required maxLength={conduitExclusionLimit} rows={2} value={control.reason}
                  onChange={(event) => setControl(id, { ...control, reason: event.target.value })} />
              </label>}
            </div>;
          })}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving || !versionId || !readIecConduitDraft(editing.draft)} className="rounded-md bg-indigo-700 px-2.5 py-1.5 text-white hover:bg-indigo-800 disabled:opacity-50">
            {saving ? t.saving : t.save}
          </button>
          <button type="button" disabled={saving} className={button} onClick={() => setEditing(null)}>{t.cancel}</button>
        </div>
      </form>}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{t[error]}</p>}
      {saved && <p role="status" className="mt-2 text-xs text-green-800">{t.saved}</p>}
    </details>
  );
}
