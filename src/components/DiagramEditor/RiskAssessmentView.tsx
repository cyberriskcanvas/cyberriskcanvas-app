'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Link2, Pencil, Search } from 'lucide-react';
import { saveRiskAssessment } from '@/actions/riskAssessment';
import { saveMeasureLinks } from '@/actions/measureVerification';
import { useCollaboration } from '@/hooks/useCollaboration';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useVerificationT } from '@/i18n/verification';
import { useSecurityRequirementsT } from '@/i18n/securityRequirements';
import { useDiagramStore } from '@/store/diagramStore';
import { aggregateDiagram } from '@/utils/aggregateDiagram';
import { cn } from '@/utils/cn';
import { calcRiskLevel, type RiskAssessmentTarget, type RiskEdit } from '@/utils/riskAssessment';
import { requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { RiskAssessmentForm } from './RiskAssessmentForm';
import { MeasureLinksForm, type MeasureLinks } from './MeasureLinksForm';
import { ProductRequirementsPanel } from './ProductRequirementsPanel';

const views = ['risks', 'threats', 'measures', 'assets', 'requirements'] as const;
type View = (typeof views)[number];
type TableView = Exclude<View, 'requirements'>;
type Row = { id: string; componentId: string; componentLabel: string; cells: string[] };

export function RiskAssessmentView({ diagramId, projectId, currentVersionId, editableVersionId, target, requirements, onRequirementsChange, onOpenComponent }: {
  diagramId: string;
  projectId: string;
  currentVersionId: string | null;
  editableVersionId: string | null;
  target: RiskAssessmentTarget | null;
  requirements: ProductSecurityRequirement[];
  onRequirementsChange: (requirements: ProductSecurityRequirement[]) => void;
  onOpenComponent: (componentId: string, tab: TableView | 'security-tests') => void;
}) {
  const t = useRiskAssessmentT();
  const vt = useVerificationT();
  const rt = useSecurityRequirementsT();
  useCollaboration(diagramId);
  const nodes = useDiagramStore((state) => state.nodes);
  const diagramReady = useDiagramStore((state) => state.diagramId === diagramId);
  const [view, setView] = useState<View>('risks');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const linkedRow = useRef<HTMLTableRowElement>(null);
  const summary = useMemo(() => aggregateDiagram(nodes, [], requirements), [nodes, requirements]);
  const risksByKey = new Map(summary.risks.map((risk) => [rowKey(risk), risk]));
  const requestedKey = diagramReady && target && target.versionId === currentVersionId
    ? rowKey({ componentId: target.componentId, id: target.riskId }) : null;
  const linkedKey = requestedKey && risksByKey.has(requestedKey) ? requestedKey : null;
  const measuresByKey = new Map(summary.measures.map((measure) => [rowKey(measure), measure]));
  const testsByComponent = new Map(summary.components.map((component) => [component.id, component.data.securityTests ?? []]));
  const traceabilityByKey = new Map(summary.traceabilityRows.map((row) => [rowKey({ id: row.measureId, componentId: row.componentId }), row]));
  const ratedThreats = new Set(summary.risks.map((risk) => JSON.stringify([risk.componentId, risk.threatId])));

  const tableView = view === 'requirements' ? 'risks' : view;
  const columns = {
    risks: [t.columns.risk, t.original, t.residual, t.columns.status],
    threats: [t.columns.threat, 'STRIDE', t.columns.status],
    measures: [t.columns.measure, t.columns.status, t.columns.owner, t.columns.dueDate, rt.title, vt.tests],
    assets: [t.columns.asset, t.columns.category],
  }[tableView];

  const rowsByView: Record<TableView, Row[]> = {
    risks: [...summary.risks].sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact).map((risk) => ({
      ...risk,
      cells: [
        risk.threatName ?? '—',
        `${t.levels[risk.level]} (${risk.likelihood * risk.impact})`,
        risk.residualRisk
          ? `${t.levels[calcRiskLevel(risk.residualRisk.likelihood, risk.residualRisk.impact)]} (${risk.residualRisk.likelihood * risk.residualRisk.impact})`
          : '—',
        t.status[risk.acceptedBy ? 'risk-accepted' : risk.status] ?? '—',
      ],
    })),
    threats: summary.components.flatMap(({ id, label, data }) => (data.threats ?? []).map((threat) => ({
      id: threat.id, componentId: id, componentLabel: label,
      cells: [threat.name, threat.stride, threat.draft ? t.draft : ratedThreats.has(JSON.stringify([id, threat.id])) ? t.assessed : t.needsRating],
    }))),
    measures: summary.measures.map((measure) => {
      const trace = traceabilityByKey.get(rowKey(measure));
      const tests = trace?.verification.tests ?? [];
      const linkedRequirements = trace?.requirements ?? [];
      return {
        ...measure,
        cells: [
          measure.title, t.status[measure.status] ?? '—', measure.owner || '—', measure.dueDate || '—',
          linkedRequirements.map(({ requirement }) => requirement
            ? `${requirementCode(requirement.number)} ${requirement.title}`
            : rt.missing).join(' · ') || '—',
          tests.map((test) => test.status === 'missing' ? vt.deletedTest : test.title).join(' · ') || '—',
        ],
      };
    }),
    assets: summary.assets.map((asset) => ({
      ...asset,
      cells: [asset.name, asset.category ?? '—'],
    })),
  };
  const query = search.trim().toLocaleLowerCase();
  const visibleRows = rowsByView[tableView].filter((row) =>
    rowKey(row) === editing || [row.componentLabel, ...row.cells].some((value) => value.toLocaleLowerCase().includes(query)),
  );

  useEffect(() => {
    if (view !== 'risks' || !linkedKey) return;
    linkedRow.current?.focus({ preventScroll: true });
    linkedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [view, linkedKey]);

  async function save(row: Row, expected: RiskEdit, edit: RiskEdit) {
    if (!editableVersionId) return;
    setFeedback(null);
    try {
      const result = await saveRiskAssessment({ diagramId, versionId: editableVersionId, componentId: row.componentId, riskId: row.id, expected, edit });
      if ('risk' in result && useDiagramStore.getState().diagramId === diagramId) {
        useDiagramStore.getState().replaceRisk(row.componentId, result.risk);
      }
      if (result.status !== 'invalid') setEditing(null);
      setFeedback({ text: t[result.status], error: result.status !== 'saved' });
    } catch {
      setFeedback({ text: t.failed, error: true });
    }
  }

  async function saveLinks(row: Row, expected: MeasureLinks, links: MeasureLinks) {
    if (!editableVersionId) return;
    setFeedback(null);
    try {
      const result = await saveMeasureLinks({
        diagramId, versionId: editableVersionId, componentId: row.componentId, measureId: row.id, expected, links,
      });
      if ('measure' in result && useDiagramStore.getState().diagramId === diagramId) {
        useDiagramStore.getState().setMeasureLinks(row.componentId, row.id,
          result.measure.securityTestIds ?? [], result.measure.securityRequirementIds ?? []);
      }
      if (result.status !== 'invalid') setEditing(null);
      setFeedback({ text: vt[result.status], error: result.status !== 'saved' });
    } catch {
      setFeedback({ text: vt.failed, error: true });
    }
  }

  return (
    <main className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[90rem]">
        <h1 className="text-xl font-semibold text-[#1a1917]">{t.title}</h1>
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1">
            {views.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={view === item}
                onClick={() => { setView(item); setEditing(null); setFeedback(null); }}
                className={cn('rounded-md px-3 py-1.5 text-sm font-medium',
                  view === item ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#eeeae4]')}
              >
                {item === 'requirements' ? rt.title : t.views[item]} <span className="ml-1 tabular-nums">
                  {item === 'requirements' ? requirements.length : rowsByView[item].length}
                </span>
              </button>
            ))}
          </div>
          <label className="flex w-full items-center gap-2 rounded-md border border-[#ded9cf] bg-white px-3 py-1.5 sm:w-64">
            <Search size={16} className="shrink-0 text-[#6b6460]" />
            <input
              type="search"
              aria-label={t.search}
              placeholder={t.search}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 text-sm"
            />
          </label>
        </div>
        {feedback && (
          <p role={feedback.error ? 'alert' : 'status'} className={cn('mb-3 text-sm', feedback.error ? 'text-red-700' : 'text-green-800')}>
            {feedback.text}
          </p>
        )}
        {view === 'risks' && diagramReady && target && !linkedKey && (
          <p role="status" className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {target.versionId === currentVersionId ? t.linkedMissing : t.linkedVersionChanged}
          </p>
        )}
        {view === 'requirements' ? (
          <ProductRequirementsPanel projectId={projectId} versionId={editableVersionId} requirements={requirements}
            measures={summary.measures} query={query} onChange={onRequirementsChange} />
        ) : <div className="overflow-x-auto rounded-lg border border-[#e5e1d8] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#e5e1d8] bg-[#f4f1ec] text-xs text-[#6b6460]">
              <tr>
                {[t.columns.component, ...columns].map((column) => <th key={column} scope="col" className="px-3 py-3">{column}</th>)}
                <th scope="col" className="sr-only">{t.openInCanvas}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {visibleRows.map((row) => {
                const key = rowKey(row);
                const linked = view === 'risks' && key === linkedKey;
                const risk = view === 'risks' ? risksByKey.get(key) : undefined;
                const measure = view === 'measures' ? measuresByKey.get(key) : undefined;
                const linkable = measure && !measure.riskAccepted && measure.status !== 'risk-accepted';
                return (
                  <Fragment key={key}>
                    <tr ref={linked ? linkedRow : undefined} tabIndex={linked ? -1 : undefined} aria-current={linked ? true : undefined}
                      className={cn('hover:bg-[#faf9f7]', linked && 'bg-indigo-50 hover:bg-indigo-50')}>
                      <th scope="row" className="px-3 py-2.5 font-medium">{row.componentLabel}</th>
                      {row.cells.map((cell, index) => <td key={columns[index]} className="px-3 py-2.5">{cell}</td>)}
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        {risk && editableVersionId && (
                          <button
                            type="button"
                            disabled={editing !== null}
                            onClick={() => { setEditing(key); setFeedback(null); }}
                            className="mr-1 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4] disabled:opacity-50"
                          >
                            <Pencil size={14} /> {t.edit}
                          </button>
                        )}
                        {linkable && editableVersionId && (
                          <button
                            type="button"
                            disabled={editing !== null}
                            onClick={() => { setEditing(key); setFeedback(null); }}
                            className="mr-1 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4] disabled:opacity-50"
                          >
                            <Link2 size={14} /> {vt.edit}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenComponent(row.componentId, tableView)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4]"
                        >
                          {t.openInCanvas} <ArrowUpRight size={14} />
                        </button>
                      </td>
                    </tr>
                    {risk && editableVersionId && editing === key && (
                      <tr className="bg-[#faf9f7]">
                        <td colSpan={columns.length + 2}>
                          <RiskAssessmentForm risk={risk} onSave={(expected, edit) => save(row, expected, edit)} onCancel={() => { setEditing(null); setFeedback(null); }} />
                        </td>
                      </tr>
                    )}
                    {linkable && editableVersionId && editing === key && (
                      <tr className="bg-[#faf9f7]">
                        <td colSpan={columns.length + 2}>
                          <MeasureLinksForm
                            testIds={measure.securityTestIds ?? []}
                            tests={testsByComponent.get(row.componentId) ?? []}
                            requirementIds={measure.securityRequirementIds ?? []}
                            requirements={requirements}
                            onSave={(expected, selected) => saveLinks(row, expected, selected)}
                            onCancel={() => { setEditing(null); setFeedback(null); }}
                            onOpenTests={() => onOpenComponent(row.componentId, 'security-tests')}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 2} className="px-3 py-10 text-center text-[#6b6460]">
                    {rowsByView[tableView].length === 0 ? t.empty : t.noMatches}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>}
      </div>
    </main>
  );
}

function rowKey(row: Pick<Row, 'componentId' | 'id'>) {
  return JSON.stringify([row.componentId, row.id]);
}
