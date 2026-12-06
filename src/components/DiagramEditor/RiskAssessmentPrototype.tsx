'use client';

import { Fragment, useState, type FormEvent, type ReactNode } from 'react';
import { calcRiskLevel, LEVEL_COLORS } from '@/components/DetailPanel/tabs/RisksTab';
import { STRIDE_RISK_DEFAULTS } from '@/components/DetailPanel/tabs/ThreatsTab';
import { useRiskAssessmentPrototypeT } from '@/i18n/riskAssessmentPrototype';
import { useDiagramStore } from '@/store/diagramStore';
import type { Measure, NodeData, Risk, Threat } from '@/types';
import { cn } from '@/utils/cn';

type View = 'risks' | 'measures' | 'assets';
type PreviewRisk = Risk & { assetIds?: string[] };
type PreviewData = Partial<Pick<NodeData, 'threats' | 'assets' | 'measures'>> & { risks?: PreviewRisk[] };
type Selection = { nodeId: string; riskId: string };

const views: View[] = ['risks', 'measures', 'assets'];
const ratings = [1, 2, 3, 4, 5] as const;
const riskStatuses = ['open', 'in-progress', 'mitigated'] as const;
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 font-medium text-[#3d3a36] hover:bg-[#f4f1ec] disabled:opacity-50';
const field = 'rounded-md border border-[#ded9cf] bg-white px-2 py-1.5 text-[#3d3a36] disabled:opacity-70';

function Table({ columns, children, empty }: { columns: string[]; children: ReactNode[]; empty: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-[#e5e1d8] bg-white">
      <table className="w-full whitespace-nowrap text-left text-sm [&_td]:px-3 [&_td]:py-2.5">
        <thead className="bg-[#f4f1ec] text-xs text-[#6b6460]">
          <tr>{columns.map((column) => <th key={column} scope="col" className="px-3 py-3 font-semibold">{column}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-[#eeeae4]">
          {children.length ? children : <tr><td colSpan={columns.length} className="text-center text-[#6b6460]">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// Keep edits in a local overlay so testing on an existing diagram cannot change its assessment.
export function RiskAssessmentPrototype({ readOnly }: { readOnly: boolean }) {
  const t = useRiskAssessmentPrototypeT();
  const nodes = useDiagramStore((state) => state.nodes);
  const [view, setView] = useState<View>('risks');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<Record<string, PreviewData>>({});
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [newMeasure, setNewMeasure] = useState('');

  const components = nodes.filter((node) => node.type === 'hardware' || node.type === 'software').map((node) => {
    const data = { ...node.data, ...preview[node.id] };
    const risks: PreviewRisk[] = data.risks ?? [];
    return {
      id: node.id, label: data.label, threats: data.threats ?? [], risks,
      assets: data.assets ?? [], measures: data.measures ?? [],
    };
  });

  const matches = (component: string, name: string) => `${component} ${name}`.toLowerCase().includes(query.trim().toLowerCase());
  const suggestions = components.flatMap((component) => component.threats
    .filter((threat) => threat.draft && matches(component.label, threat.name))
    .map((threat) => ({ component, threat, key: JSON.stringify([component.id, threat.id]) })));
  const hidden = suggestions.filter(({ key }) => dismissed.includes(key)).length;
  const visibleSuggestions = suggestions.filter(({ key }) => showHidden || !dismissed.includes(key));

  const patch = (nodeId: string, data: PreviewData) => {
    if (!readOnly) setPreview((previous) => ({ ...previous, [nodeId]: { ...previous[nodeId], ...data } }));
  };

  const selectRisk = (next: Selection | null) => {
    setSelection(next);
    setNewMeasure('');
  };

  const rate = (component: typeof components[number], threat: Threat) => {
    const threats = component.threats.map((item) => item.id === threat.id ? { ...item, draft: undefined } : item);
    if (component.risks.some((risk) => risk.threatId === threat.id)) {
      patch(component.id, { threats });
      return;
    }
    const { likelihood, impact } = STRIDE_RISK_DEFAULTS[threat.stride];
    const risk: PreviewRisk = {
      id: crypto.randomUUID(), threatId: threat.id, likelihood, impact,
      level: calcRiskLevel(likelihood, impact), status: 'open',
    };
    patch(component.id, {
      threats,
      risks: [...component.risks, risk],
    });
  };

  const updateRisk = (component: typeof components[number], risk: PreviewRisk, changes: Partial<PreviewRisk>) => {
    const next = { ...risk, ...changes };
    next.level = calcRiskLevel(next.likelihood, next.impact);
    patch(component.id, { risks: component.risks.map((item) => item.id === risk.id ? next : item) });
  };

  const selectedComponent = components.find((component) => component.id === selection?.nodeId);
  const selectedRisk = selectedComponent?.risks.find((risk) => risk.id === selection?.riskId);
  const selectedThreat = selectedComponent?.threats.find((threat) => threat.id === selectedRisk?.threatId);

  const addMeasure = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newMeasure.trim();
    if (!selectedComponent || !selectedRisk || !title) return;
    patch(selectedComponent.id, {
      measures: [...selectedComponent.measures, {
        id: crypto.randomUUID(), title, status: 'open', riskId: selectedRisk.id,
      }],
    });
    setNewMeasure('');
  };

  const riskDetails = selectedComponent && selectedRisk && (
    <section className="rounded-lg border border-[#e5e1d8] bg-white p-4 text-sm">
      <h2 className="font-semibold">{selectedComponent.label} · {selectedThreat?.name ?? t.unnamedThreat}</h2>
      {selectedThreat?.description && <p className="mt-1 text-[#6b6460]">{selectedThreat.description}</p>}
      {selectedRisk.mitigation && <p className="mt-1 text-[#6b6460]">{selectedRisk.mitigation}</p>}
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <fieldset disabled={readOnly} className="space-y-2">
          <legend className="mb-2 font-medium">{t.assetLinks}</legend>
          {selectedComponent.assets.filter((asset) => !asset.draft).map((asset) => {
            const ids = selectedRisk.assetIds ?? [];
            return (
              <label key={asset.id} className="flex items-center gap-2">
                <input type="checkbox" checked={ids.includes(asset.id)} onChange={(event) => updateRisk(selectedComponent, selectedRisk, { assetIds: event.target.checked ? [...ids, asset.id] : ids.filter((id) => id !== asset.id) })} />
                {asset.name}
              </label>
            );
          })}
          {!selectedComponent.assets.some((asset) => !asset.draft) && <p className="text-[#6b6460]">{t.noAssets}</p>}
        </fieldset>
        <fieldset disabled={readOnly} className="space-y-2">
          <legend className="mb-2 font-medium">{t.measureLinks}</legend>
          {selectedComponent.measures.map((measure) => {
            const linkedElsewhere = !!measure.riskId && measure.riskId !== selectedRisk.id && selectedComponent.risks.some((risk) => risk.id === measure.riskId);
            return (
              <label key={measure.id} className="flex items-center gap-2">
                <input type="checkbox" checked={measure.riskId === selectedRisk.id} disabled={linkedElsewhere} onChange={(event) => patch(selectedComponent.id, { measures: selectedComponent.measures.map((item) => item.id === measure.id ? { ...item, riskId: event.target.checked ? selectedRisk.id : undefined } : item) })} />
                {measure.title}{linkedElsewhere && <span className="text-xs text-[#6b6460]">({t.linkedElsewhere})</span>}
              </label>
            );
          })}
          {!selectedComponent.measures.length && <p className="text-[#6b6460]">{t.noMeasures}</p>}
          {!readOnly && (
            <form onSubmit={addMeasure} className="flex flex-wrap gap-2">
              <input className={field} value={newMeasure} onChange={(event) => setNewMeasure(event.target.value)} placeholder={t.newMeasure} aria-label={t.newMeasure} />
              <button type="submit" className={button} disabled={!newMeasure.trim()}>{t.add}</button>
            </form>
          )}
        </fieldset>
      </div>
    </section>
  );

  return (
    <section className="h-full overflow-y-auto px-4 py-5 sm:px-6" aria-label={t.title}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#1a1917]">{t.title}</h1>
          <p className="mt-1 text-xs text-[#6b6460]">{t.preview}</p>
        </div>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t.search} placeholder={t.search} className={cn(field, 'w-full text-sm sm:w-64')} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2" aria-label={t.title}>
        {views.map((item) => (
          <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)} className={cn(button, 'text-sm aria-pressed:border-[#1e293b] aria-pressed:bg-[#1e293b] aria-pressed:text-white')}>
            {t.tabs[item]}
          </button>
        ))}
      </div>

      {view === 'risks' && (
        <div className="space-y-4">
          {suggestions.length > 0 && (
            <section className="rounded-lg border border-[#e5e1d8] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e1d8] px-3 py-2.5">
                <h2 className="text-sm font-semibold">{t.proposals}</h2>
                {hidden > 0 && (
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={showHidden} onChange={(event) => setShowHidden(event.target.checked)} />
                    {t.showHidden(hidden)}
                  </label>
                )}
              </div>
              <ul className="divide-y divide-[#eeeae4] text-sm">
                {visibleSuggestions.map(({ component, threat, key }) => (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span><strong>{component.label}</strong> · {threat.name}</span>
                    {dismissed.includes(key) ? (
                      <button className={button} disabled={readOnly} onClick={() => setDismissed((items) => items.filter((id) => id !== key))}>{t.restore}</button>
                    ) : (
                      <div className="flex gap-2">
                        <button className={button} disabled={readOnly} onClick={() => rate(component, threat)}>{t.applicable}</button>
                        <button className={button} disabled={readOnly} onClick={() => setDismissed((items) => [...items, key])}>{t.notApplicable}</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Table columns={[t.component, t.threat, t.likelihood, t.impact, t.score, t.status, t.tabs.assets, t.tabs.measures, t.details]} empty={t.empty}>
            {components.flatMap((component) => [
              ...component.threats.filter((threat) => !threat.draft && matches(component.label, threat.name) && !component.risks.some((risk) => risk.threatId === threat.id)).map((threat) => (
                <tr key={JSON.stringify([component.id, 'threat', threat.id])}>
                  <td>{component.label}</td>
                  <td>{threat.name}</td>
                  <td colSpan={4} className="text-[#6b6460]">{t.unassessed}</td>
                  <td>–</td><td>–</td>
                  <td><button className={button} disabled={readOnly} onClick={() => rate(component, threat)}>{t.assess}</button></td>
                </tr>
              )),
              ...component.risks.map((risk) => {
                const name = component.threats.find((threat) => threat.id === risk.threatId)?.name ?? t.unnamedThreat;
                if (!matches(component.label, name)) return null;
                const isSelected = selection?.nodeId === component.id && selection.riskId === risk.id;
                return (
                  <Fragment key={JSON.stringify([component.id, 'risk', risk.id])}>
                    <tr className={isSelected ? 'bg-[#f4f1ec]' : undefined}>
                      <td>{component.label}</td>
                      <td>{name}</td>
                      {(['likelihood', 'impact'] as const).map((dimension) => (
                        <td key={dimension}>
                          <select aria-label={`${t[dimension]} · ${name}`} className={field} disabled={readOnly} value={risk[dimension]} onChange={(event) => updateRisk(component, risk, { [dimension]: Number(event.target.value) as Risk[typeof dimension] })}>
                            {ratings.map((rating) => <option key={rating}>{rating}</option>)}
                          </select>
                        </td>
                      ))}
                      <td><span className={cn('rounded border px-1.5 py-0.5 text-xs font-medium', LEVEL_COLORS[risk.level])}>{risk.likelihood * risk.impact} · {t.levels[risk.level]}</span></td>
                      <td>
                        <select aria-label={`${t.status} · ${name}`} className={field} disabled={readOnly} value={risk.status} onChange={(event) => updateRisk(component, risk, { status: event.target.value as Risk['status'] })}>
                          {riskStatuses.map((status) => <option key={status} value={status}>{t.statusLabels[status]}</option>)}
                        </select>
                      </td>
                      <td>{component.assets.filter((asset) => risk.assetIds?.includes(asset.id)).length}</td>
                      <td>{component.measures.filter((measure) => measure.riskId === risk.id).length}</td>
                      <td><button className={button} aria-expanded={isSelected} onClick={() => selectRisk(isSelected ? null : { nodeId: component.id, riskId: risk.id })}>{isSelected ? t.close : t.details}</button></td>
                    </tr>
                    {isSelected && <tr><td colSpan={9} className="whitespace-normal">{riskDetails}</td></tr>}
                  </Fragment>
                );
              }).filter((row) => row !== null),
            ])}
          </Table>
        </div>
      )}

      {view === 'measures' && (
        <Table columns={[t.component, t.name, t.assignedRisks, t.status]} empty={t.empty}>
          {components.flatMap((component) => component.measures.filter((measure) => matches(component.label, measure.title)).map((measure) => {
            const risk = component.risks.find((item) => item.id === measure.riskId);
            const threat = risk && component.threats.find((item) => item.id === risk.threatId);
            return (
              <tr key={JSON.stringify([component.id, measure.id])}>
                <td>{component.label}</td><td>{measure.title}</td>
                <td>{risk ? <button className={button} onClick={() => { setQuery(''); setView('risks'); selectRisk({ nodeId: component.id, riskId: risk.id }); }}>{threat?.name ?? t.unnamedThreat}</button> : '–'}</td>
                <td>
                  {measure.status === 'risk-accepted' ? t.statusLabels[measure.status] : (
                    <select aria-label={`${t.status} · ${measure.title}`} className={field} disabled={readOnly} value={measure.status} onChange={(event) => patch(component.id, { measures: component.measures.map((item) => item.id === measure.id ? { ...item, status: event.target.value as Measure['status'] } : item) })}>
                      {riskStatuses.map((status) => <option key={status} value={status}>{t.statusLabels[status]}</option>)}
                    </select>
                  )}
                </td>
              </tr>
            );
          }))}
        </Table>
      )}

      {view === 'assets' && (
        <Table columns={[t.component, t.name, t.category, t.assignedRisks, t.status]} empty={t.empty}>
          {components.flatMap((component) => component.assets.filter((asset) => matches(component.label, asset.name)).map((asset) => (
            <tr key={JSON.stringify([component.id, asset.id])}>
              <td>{component.label}</td><td>{asset.name}</td><td>{asset.category}</td>
              <td>{component.risks.filter((risk) => risk.assetIds?.includes(asset.id)).length}</td>
              <td>
                {asset.draft ? (
                  <button className={button} disabled={readOnly} onClick={() => patch(component.id, { assets: component.assets.map((item) => item.id === asset.id ? { ...item, draft: undefined } : item) })}>{t.confirmAsset}</button>
                ) : '–'}
              </td>
            </tr>
          )))}
        </Table>
      )}
    </section>
  );
}
