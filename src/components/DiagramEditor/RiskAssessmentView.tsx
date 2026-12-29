'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, Download, Link2, Pencil, Plus, Search, Upload } from 'lucide-react';
import { saveCanvasDiagram } from '@/services/saveCanvasDiagram';
import type { AssetCategory } from '@/types';
import { saveBulkRiskPlanning } from '@/actions/bulkRiskPlanning';
import { saveRiskAssessment } from '@/actions/riskAssessment';
import { saveMeasureLinks } from '@/actions/measureVerification';
import { reviewThreatSuggestion } from '@/actions/threatSuggestionReview';
import { useCollaboration } from '@/hooks/useCollaboration';
import { useRiskSpreadsheetT } from '@/i18n/riskSpreadsheet';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useResidualReviewT } from '@/i18n/residualRiskReview';
import { useVerificationT } from '@/i18n/verification';
import { useSecurityRequirementsT } from '@/i18n/securityRequirements';
import { useDiagramStore } from '@/store/diagramStore';
import { useLanguageStore } from '@/store/languageStore';
import { useProjectStore } from '@/store/projectStore';
import { aggregateDiagram } from '@/utils/aggregateDiagram';
import { assessmentCsvFilename, assessmentTableData, formatAssessmentCsv } from '@/utils/assessmentCsv';
import { riskPlanningSnapshot, type BulkRiskSelection, type RiskPlanningChanges } from '@/utils/bulkRiskPlanning';
import { downloadAssessmentXlsx } from '@/utils/assessmentXlsx';
import { cn } from '@/utils/cn';
import { downloadCsv } from '@/utils/csv';
import { localDateKey } from '@/utils/measurePlanning';
import { calcRiskLevel, type RiskAssessmentTarget, type RiskEdit, type RiskMeasureDraft } from '@/utils/riskAssessment';
import { isRiskReviewDue, readRiskPlanning, riskAcceptanceState, riskPlanningDate } from '@/utils/riskPlanning';
import { riskTreatmentLinkLabel } from '@/utils/riskTreatment';
import {
  assessmentRowKey as rowKey, assessmentTableViews, defaultAssessmentFilters, groupRiskAssessmentRows, riskAssessmentRows,
  type AssessmentRow as Row, type AssessmentTableView as TableView,
} from '@/utils/riskAssessmentTable';
import { assessmentViewStoragePrefix } from '@/utils/assessmentSavedViews';
import { requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import type { Threat, ThreatSuggestionReview } from '@/types';
import { BulkRiskPlanningForm } from './BulkRiskPlanningForm';
import { RiskSpreadsheetImport } from './RiskSpreadsheetImport';
import { RiskAiReview } from './RiskAiReview';
import { useRiskAiReviewT } from '@/i18n/riskAiReview';
import { RiskAssessmentForm } from './RiskAssessmentForm';
import { MeasureLinksForm, type MeasureLinks } from './MeasureLinksForm';
import { ProductRequirementsPanel } from './ProductRequirementsPanel';
import { AssessmentTableFilters } from './AssessmentTableFilters';
import { AssessmentSavedViews } from './AssessmentSavedViews';
import { ThreatReviewForm, type ThreatReviewFormInput } from './ThreatReviewForm';
import { RiskAssessmentHistory } from './RiskAssessmentHistory';
import { useRiskAssessmentHistoryT } from '@/i18n/riskAssessmentHistory';
import { ResidualRiskReviewPanel } from './ResidualRiskReviewPanel';

const views = [...assessmentTableViews, 'requirements'] as const;
type View = (typeof views)[number];
type SelectedRisk = BulkRiskSelection & { label: string };
type ThreatRow = Row & {
  threat: Threat;
  review?: ThreatSuggestionReview;
  reviewStatus: 'draft' | 'rejected' | 'assessed' | 'needsRating';
};
const reviewButton = 'rounded-md border border-[#ded9cf] bg-white px-2 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4] disabled:opacity-50';
const primaryRowButton = 'inline-flex items-center gap-1 rounded-md bg-[#1e293b] px-2 py-1 text-xs font-medium text-white hover:bg-[#334155] disabled:opacity-50';
const transferButton = 'inline-flex min-w-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-[#eeeae4] disabled:opacity-50';
const primaryThreatAction = { draft: 'confirm', needsRating: 'assess', rejected: 'restore', assessed: null } as const;

function groupByKey<T>(entries: T[], keyOf: (entry: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const group = grouped.get(key);
    if (group) group.push(entry);
    else grouped.set(key, [entry]);
  }
  return grouped;
}

export function RiskAssessmentView({
  diagramId, projectId, userId, productName, diagramName, currentVersionId, editableVersionId, target,
  requirements, onRequirementsChange, onOpenDesign, onOpenComponent, initialView, initialComponentId,
}: {
  diagramId: string;
  projectId: string;
  userId: string;
  productName: string;
  diagramName: string;
  currentVersionId: string | null;
  editableVersionId: string | null;
  target: RiskAssessmentTarget | null;
  requirements: ProductSecurityRequirement[];
  onRequirementsChange: (requirements: ProductSecurityRequirement[]) => void;
  onOpenDesign: () => void;
  onOpenComponent: (componentId: string, tab: TableView | 'security-tests') => void;
  initialView: 'requirements' | 'risks' | 'assets';
  initialComponentId?: string | null;
}) {
  const t = useRiskAssessmentT();
  const xt = useRiskSpreadsheetT();
  const ai = useRiskAiReviewT();
  const vt = useVerificationT();
  const rt = useSecurityRequirementsT();
  const locale = useLanguageStore((state) => state.lang);
  const versionNumber = useProjectStore((state) =>
    state.activeVersion && state.activeVersion.id === currentVersionId ? state.activeVersion.number : null,
  );
  useCollaboration(diagramId);
  const nodes = useDiagramStore((state) => state.nodes);
  const diagramReady = useDiagramStore((state) => state.diagramId === diagramId);
  const [view, setView] = useState<View>(initialView);
  const [selectedRiskKey, setSelectedRiskKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const transferMenu = useRef<HTMLDetailsElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const inlineEditor = useRef<HTMLElement>(null);
  const [filters, setFilters] = useState(() => ({ ...defaultAssessmentFilters, component: initialComponentId ?? '' }));
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickComponentId, setQuickComponentId] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickCategory, setQuickCategory] = useState<AssetCategory>('data');
  const [quickStride, setQuickStride] = useState<Threat['stride']>('T');
  const [quickSaving, setQuickSaving] = useState(false);
  const [selected, setSelected] = useState(new Map<string, SelectedRisk>());
  const [importOpen, setImportOpen] = useState(false);
  const [xlsxPending, setXlsxPending] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPending, setBulkPending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [historyRisk, setHistoryRisk] = useState<string | null>(null);
  const { t: historyT } = useRiskAssessmentHistoryT();
  const [reviewingRisk, setReviewingRisk] = useState<string | null>(null);
  const residualReviewT = useResidualReviewT();
  const [riskPanelTab, setRiskPanelTab] = useState<'form' | 'history' | 'residual' | 'ai'>('form');
  const [threatForm, setThreatForm] = useState<{ key: string; action: ThreatReviewFormInput['action']; revision: number } | null>(null);
  const [reviewPending, setReviewPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const selectAll = useRef<HTMLInputElement>(null);
  const rawRisks = useMemo(() => new Map(nodes.flatMap(({ id: componentId, data }) =>
    (data.risks ?? []).map((risk) => [rowKey({ id: risk.id, componentId }), risk] as const),
  )), [nodes]);
  const linkedRow = useRef<HTMLTableRowElement>(null);
  const summary = useMemo(() => aggregateDiagram(nodes, [], requirements), [nodes, requirements]);
  const risksByKey = new Map(summary.risks.map((risk) => [rowKey(risk), risk]));
  const requestedKey = diagramReady && target && target.versionId === currentVersionId
    ? rowKey({ componentId: target.componentId, id: target.riskId }) : null;
  const focusKey = selectedRiskKey ?? requestedKey;
  const linkedKey = focusKey && risksByKey.has(focusKey) ? focusKey : null;
  const measuresByKey = new Map(summary.measures.map((measure) => [rowKey(measure), measure]));
  const assetsByComponent = groupByKey(summary.assets, ({ componentId }) => componentId);
  const risksByAsset = groupByKey(summary.risks.flatMap((risk) =>
    [...new Set(risk.assetIds)].map((id) => ({ assetKey: rowKey({ componentId: risk.componentId, id }), risk }))), ({ assetKey }) => assetKey);
  const testsByComponent = new Map(summary.components.map((component) => [component.id, component.data.securityTests ?? []]));
  const traceabilityByKey = new Map(summary.traceabilityRows.map((row) => [rowKey({ id: row.measureId, componentId: row.componentId }), row]));
  const ratedThreats = new Set(summary.risks.map((risk) => JSON.stringify([risk.componentId, risk.threatId])));
  const threatRows = summary.components.flatMap(({ id, label, data }): ThreatRow[] => {
    const records = data.threatSuggestionReviews ?? [];
    const reviews = new Map(records.map((review) => [review.threat.id, review]));
    const active = data.threats ?? [];
    const activeIds = new Set(active.map((threat) => threat.id));
    const rejected = records.filter((review) => review.action === 'reject' && !activeIds.has(review.threat.id));
    return [...active, ...rejected.map(({ threat }) => threat)].map((threat) => {
      const review = reviews.get(threat.id);
      const reviewStatus = !activeIds.has(threat.id) ? 'rejected'
        : threat.draft ? 'draft' : ratedThreats.has(JSON.stringify([id, threat.id])) ? 'assessed' : 'needsRating';
      const status = reviewStatus === 'rejected' ? t.threatReview.rejected : t[reviewStatus];
      const reason = reviewStatus === 'rejected' ? review?.rejection?.reason : undefined;
      return {
        id: threat.id, componentId: id, componentLabel: label, threat, review, reviewStatus,
        status: [reviewStatus, status], cells: [threat.name, threat.stride, [status, reason].filter(Boolean).join(' · ')],
      };
    });
  });
  const threatsByKey = new Map(threatRows.map((row) => [rowKey(row), row]));
  const requirementsById = new Map(requirements.map((requirement) => [requirement.id, requirement]));
  const requirementsForRisk = (riskKey: string) => [...new Set(risksByKey.get(riskKey)?.securityRequirementIds)].map((id) => {
    const requirement = requirementsById.get(id);
    return {
      id, requirement,
      label: requirement
        ? [`${requirementCode(requirement.number)} · ${requirement.title}`, requirement.archived && rt.archived].filter(Boolean).join(' · ')
        : `${rt.missing} (${id})`,
    };
  });

  const tableView = view === 'requirements' ? 'risks' : view;
  const columns = {
    risks: [t.columns.risk, rt.title, t.original, t.targetRisk, t.residual, t.columns.status, t.columns.owner, t.acceptanceExpiresOn, t.reviewDueOn, t.treatment.links],
    threats: [t.columns.threat, 'STRIDE', t.columns.status],
    measures: [t.columns.measure, t.columns.status, t.columns.owner, t.columns.dueDate, rt.title, vt.tests, t.treatment.linkedRisks],
    assets: [t.columns.asset, t.columns.category, t.treatment.linkedRisks],
  }[tableView];

  const today = riskPlanningDate();
  const rowsByView: Record<TableView, Row[]> = {
    risks: summary.risks.map((risk): Row => {
      const score = risk.likelihood * risk.impact;
      const acceptance = riskAcceptanceState(risk, today);
      const status = acceptance === 'expired' ? 'acceptance-expired' : acceptance === 'accepted' ? 'risk-accepted' : risk.status;
      const { ownerUserId, acceptanceExpiresOn, reviewDueOn } = readRiskPlanning(risk);
      const owner = risk.owner || ownerUserId;
      const reviewDue = isRiskReviewDue(risk, today);
      const assetNames = risk.treatment.assets.map((link) => riskTreatmentLinkLabel(link, t.treatment.missingAsset));
      const measureNames = risk.treatment.measures.map(({ id, label }) => label ?? id);
      const treatment = [
        assetNames.length > 0 && `${t.views.assets} · ${assetNames.join(', ')}`,
        measureNames.length > 0 && `${t.views.measures} · ${measureNames.join(', ')}`,
      ].filter(Boolean).join('\n');
      return {
        ...risk, level: risk.level, score, status: [status, t.status[status] ?? '—'],
        owner: [JSON.stringify(ownerUserId ?? ''), owner || t.filters.unassigned],
        reviewDue,
        cells: [
          risk.threatName ?? '—',
          requirementsForRisk(rowKey(risk)).map(({ label }) => label).join(' · ') || '—',
          `${t.levels[risk.level]} (${score})`,
          ...[risk.targetRisk, risk.residualRisk].map((rating) => rating
            ? `${t.levels[calcRiskLevel(rating.likelihood, rating.impact)]} (${rating.likelihood * rating.impact})`
            : '—'),
          t.status[status] ?? '—',
          owner || '—',
          acceptanceExpiresOn ?? '—',
          [reviewDueOn, reviewDue && t.reviewDue].filter(Boolean).join(' · ') || '—',
          treatment || '—',
        ],
      };
    }).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    threats: threatRows,
    measures: summary.measures.map((measure) => {
      const trace = traceabilityByKey.get(rowKey(measure));
      const tests = trace?.verification.tests ?? [];
      const linkedRequirements = trace?.requirements ?? [];
      const status = measure.riskAccepted ? 'risk-accepted' : measure.status;
      const owner = measure.owner?.trim() ?? '';
      const risk = measure.riskId && risksByKey.get(rowKey({ componentId: measure.componentId, id: measure.riskId }));
      return {
        ...measure,
        status: [status, t.status[status] ?? '—'],
        owner: [JSON.stringify(owner), owner || t.filters.unassigned],
        cells: [
          measure.title, t.status[status] ?? '—', owner || '—', measure.dueDate || '—',
          linkedRequirements.map(({ requirement }) => requirement
            ? `${requirementCode(requirement.number)} ${requirement.title}`
            : rt.missing).join(' · ') || '—',
          tests.map((test) => test.status === 'missing' ? vt.deletedTest : test.title).join(' · ') || '—',
          (risk && risk.threatName) || '—',
        ],
      };
    }),
    assets: summary.assets.map((asset) => ({
      ...asset,
      cells: [asset.name, asset.category ?? '—', risksByAsset.get(rowKey(asset))?.map(({ risk }) => risk.threatName ?? '—').join(' · ') || '—'],
    })),
  };
  const query = search.trim().toLocaleLowerCase();
  const rows = rowsByView[tableView];
  const activeEdit = editing ?? threatForm?.key ?? null;
  const visibleRows = riskAssessmentRows(rows, filters, query, activeEdit, locale);
  const matchingRows = activeEdit ? riskAssessmentRows(rows, filters, query, null, locale) : visibleRows;
  const grouping = view === 'risks' ? filters.groupBy : 'none';
  const tableRows = groupRiskAssessmentRows(visibleRows, grouping, t.levels, t.filters.unassigned)
    .flatMap(({ label, rows: groupRows }) => groupRows.map((row, index) => ({
      row, groupLabel: index === 0 ? label : null, groupSize: groupRows.length,
    })));
  const bulkAvailable = view === 'risks' && diagramReady && Boolean(editableVersionId);
  const selectedMatching = bulkAvailable ? matchingRows.filter((row) => selected.has(rowKey(row))).length : 0;
  const allMatchingSelected = matchingRows.length > 0 && selectedMatching === matchingRows.length;
  const partiallySelected = selectedMatching > 0 && !allMatchingSelected;
  const extraColumns = bulkAvailable ? 3 : 2;
  const filtered = Boolean(search || filters.component || filters.status || filters.owner || filters.level ||
    filters.reviewDue || filters.sort !== 'default' || grouping !== 'none');

  useEffect(() => {
    if (view !== 'risks' || !linkedKey) return;
    linkedRow.current?.focus({ preventScroll: true });
    linkedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [view, linkedKey]);

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = partiallySelected;
  }, [bulkAvailable, partiallySelected]);

  useEffect(() => {
    if (editing) inlineEditor.current?.focus();
  }, [editing]);

  function closeEditor() {
    setEditing(null);
    requestAnimationFrame(() => {
      if (editTrigger.current?.isConnected) editTrigger.current.focus();
      else searchInput.current?.focus();
    });
  }

  function closeTransferMenu() {
    if (transferMenu.current) transferMenu.current.open = false;
  }

  function resetFilters() {
    clearBulkSelection();
    setFilters(defaultAssessmentFilters);
    setSearch('');
    searchInput.current?.focus();
  }

  function clearBulkSelection() {
    setSelected(new Map());
    setBulkOpen(false);
  }

  function updateSelection(rows: Row[], checked: boolean) {
    setSelected((previous) => {
      const next = new Map(previous);
      for (const row of rows) {
        const key = rowKey(row);
        const risk = rawRisks.get(key);
        if (!checked) next.delete(key);
        else if (risk && !next.has(key)) next.set(key, {
          componentId: row.componentId, riskId: risk.id, expected: riskPlanningSnapshot(risk),
          label: `${row.componentLabel} · ${row.cells[0]} (${risk.id})`,
        });
      }
      return next;
    });
  }

  function applyToCurrentDiagram(apply: (store: ReturnType<typeof useDiagramStore.getState>) => void) {
    const store = useDiagramStore.getState();
    if (store.diagramId === diagramId) apply(store);
  }

  async function saveBulk(changes: RiskPlanningChanges) {
    if (!editableVersionId || bulkPending || !selected.size) return;
    setBulkPending(true);
    setFeedback(null);
    try {
      const selection = [...selected.values()].map(({ componentId, riskId, expected }) => ({ componentId, riskId, expected }));
      const result = await saveBulkRiskPlanning({ diagramId, versionId: editableVersionId, selection, changes });
      if (result.status === 'saved') {
        applyToCurrentDiagram((store) => store.applyRiskPlans(result.updates));
        setFeedback({ text: t.bulk.saved(result.updates.length), error: false });
        clearBulkSelection();
      } else if (result.status === 'conflict') {
        const labels = result.conflicts.map(({ componentId, riskId }) =>
          selected.get(rowKey({ componentId, id: riskId }))?.label ?? riskId);
        setFeedback({ text: t.bulk.conflict(labels.join('; ')), error: true });
        clearBulkSelection();
      } else {
        setFeedback({ text: result.status === 'invalid' ? t.bulk.invalid
          : result.status === 'forbidden' ? t.bulk.forbidden : t[result.status], error: true });
      }
    } catch {
      setFeedback({ text: t.bulk.failed, error: true });
    } finally {
      setBulkPending(false);
    }
  }

  function selectView(next: View) {
    if (bulkPending) return;
    clearBulkSelection();
    setImportOpen(false);
    if (next !== view) setFilters(defaultAssessmentFilters);
    setView(next);
    setSelectedRiskKey(null);
    editTrigger.current = null;
    setEditing(null);
    setQuickAddOpen(false);
    setQuickName('');
    setRiskPanelTab('form');
    setReviewingRisk(null);
    setHistoryRisk(null);
    setThreatForm(null);
    setFeedback(null);
  }

  async function reviewThreat(
    row: ThreatRow,
    review: ThreatReviewFormInput | { action: 'confirm' | 'restore' },
    expectedRevision = row.review?.revision ?? 0,
  ) {
    if (!editableVersionId || reviewPending) return;
    setReviewPending(true);
    setFeedback(null);
    try {
      const result = await reviewThreatSuggestion({
        diagramId, versionId: editableVersionId, componentId: row.componentId, threatId: row.id,
        review: { ...review, expectedRevision },
      });
      if (result.status === 'saved') {
        applyToCurrentDiagram((store) => store.applyThreatReview(row.componentId, result.change));
        setFeedback({ text: t.threatReview.saved[review.action], error: false });
      } else {
        const text = result.status === 'version-changed' ? t[result.status] : t.threatReview[result.status];
        setFeedback({ text, error: true });
      }
      if (result.status !== 'invalid') setThreatForm(null);
    } catch {
      setFeedback({ text: t.threatReview.failed, error: true });
    } finally {
      setReviewPending(false);
    }
  }

  function openThreatReview(row: ThreatRow, action: ThreatReviewFormInput['action'] | 'confirm' | 'restore') {
    if (action === 'confirm' || action === 'restore') {
      void reviewThreat(row, { action });
      return;
    }
    setFeedback(null);
    setThreatForm({ key: rowKey(row), action, revision: row.review?.revision ?? 0 });
  }

  function exportTable() {
    if (view === 'requirements' || matchingRows.length === 0) return;
    const context = { productName, diagramName, versionNumber };
    const exportRows = groupRiskAssessmentRows(matchingRows, grouping, t.levels, t.filters.unassigned).flatMap(({ rows }) => rows);
    const csv = formatAssessmentCsv(exportRows, context, { ...t.csv, component: t.columns.component, columns }, locale);
    downloadCsv(csv, assessmentCsvFilename(context, t.views[view], localDateKey(new Date())));
  }

  async function exportXlsx() {
    if (view === 'requirements' || !matchingRows.length || xlsxPending) return;
    setXlsxPending(true);
    setFeedback(null);
    try {
      const context = { productName, diagramName, versionNumber };
      const labels = { ...t.csv, component: t.columns.component, columns };
      const ordered = groupRiskAssessmentRows(matchingRows, grouping, t.levels, t.filters.unassigned).flatMap(({ rows }) => rows);
      const data = assessmentTableData(ordered, context, labels);
      const spreadsheetRisks = view === 'risks' ? ordered.flatMap((row) => {
        const risk = risksByKey.get(rowKey(row));
        return risk ? [risk] : [];
      }) : undefined;
      const filename = assessmentCsvFilename(context, t.views[view], localDateKey(new Date()), 'xlsx');
      await downloadAssessmentXlsx(filename, data, spreadsheetRisks);
    } catch {
      setFeedback({ text: xt.exportFailed, error: true });
    } finally {
      setXlsxPending(false);
    }
  }

  async function save(row: Row, expected: RiskEdit, edit: RiskEdit, newMeasure: RiskMeasureDraft | null) {
    if (!editableVersionId) return;
    setFeedback(null);
    try {
      const result = await saveRiskAssessment({ diagramId, versionId: editableVersionId, componentId: row.componentId, riskId: row.id, expected, edit, newMeasure });
      if ('risk' in result) {
        applyToCurrentDiagram((store) => store.replaceRisk(row.componentId, result.risk, result.status === 'saved' ? result.measure : undefined));
      }
      if (result.status !== 'invalid' && result.status !== 'invalid-assignee') closeEditor();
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
      if ('measure' in result) {
        applyToCurrentDiagram((store) => store.setMeasureLinks(row.componentId, row.id,
          result.measure.securityTestIds ?? [], result.measure.securityRequirementIds ?? []));
      }
      if (result.status !== 'invalid') closeEditor();
      setFeedback({ text: vt[result.status], error: result.status !== 'saved' });
    } catch {
      setFeedback({ text: vt.failed, error: true });
    }
  }

  const diagramComponents = useMemo(() =>
    nodes.filter((node) => node.type !== 'boundary' && node.type !== 'note')
      .map((node) => ({ id: node.id, label: String(node.data?.label ?? node.id) })),
  [nodes]);

  async function saveQuickEntry() {
    const componentId = quickComponentId || filters.component || diagramComponents[0]?.id;
    const trimmed = quickName.trim();
    if (!editableVersionId || !componentId || !trimmed || quickSaving) return;
    const node = useDiagramStore.getState().nodes.find((entry) => entry.id === componentId);
    if (!node) return;
    setQuickSaving(true);
    setFeedback(null);
    try {
      const store = useDiagramStore.getState();
      if (view === 'assets') {
        const assets = [...(node.data.assets ?? []), { id: crypto.randomUUID(), name: trimmed, category: quickCategory }];
        store.updateNodeData(componentId, { assets });
      } else if (view === 'threats') {
        const threats = [...(node.data.threats ?? []), { id: crypto.randomUUID(), name: trimmed, stride: quickStride }];
        store.updateNodeData(componentId, { threats });
      }
      await saveCanvasDiagram(diagramId);
      setQuickName('');
      setQuickAddOpen(false);
      setFeedback({ text: view === 'assets' ? t.quickAdd.savedAsset : t.quickAdd.savedThreat, error: false });
    } catch {
      setFeedback({ text: t.quickAdd.failed, error: true });
    } finally {
      setQuickSaving(false);
    }
  }

  return (
    <main className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[90rem]">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="text-xl font-semibold text-[#1a1917]">{t.title}</h1>
          {view !== 'requirements' && (
            <details ref={transferMenu} key={view} className="group min-w-0 rounded-md border border-[#ded9cf] bg-white">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-[#eeeae4] [&::-webkit-details-marker]:hidden">
                {t.tableActions}
                <ChevronDown size={14} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
              </summary>
              <div className="flex flex-col border-t border-[#ded9cf] p-1">
                <button type="button" disabled={!diagramReady || matchingRows.length === 0} title={t.csv.scope}
                  onClick={() => { closeTransferMenu(); exportTable(); }}
                  className={transferButton}>
                  <Download size={14} aria-hidden="true" className="shrink-0" /> {t.csv.download}
                </button>
                <button type="button" disabled={!diagramReady || matchingRows.length === 0 || xlsxPending} title={t.csv.scope}
                  onClick={() => { closeTransferMenu(); void exportXlsx(); }} className={transferButton}>
                  <Download size={14} aria-hidden="true" className="shrink-0" /> {xt.export}
                </button>
                {bulkAvailable && (
                  <button type="button" aria-expanded={importOpen}
                    onClick={() => { closeTransferMenu(); setImportOpen(!importOpen); }}
                    className={transferButton}>
                    <Upload size={14} aria-hidden="true" className="shrink-0" /> {xt.title}
                  </button>
                )}
              </div>
            </details>
          )}
        </header>
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1">
            {views.map((item) => (
              <button
                key={item}
                type="button"
                disabled={bulkPending}
                aria-pressed={view === item}
                onClick={() => selectView(item)}
                className={cn('rounded-md px-3 py-1.5 text-sm font-medium',
                  view === item ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#eeeae4]')}
              >
                {item === 'requirements' ? rt.title : t.views[item]} <span className="ml-1 tabular-nums">
                  {item === 'requirements' ? requirements.length : rowsByView[item].length}
                </span>
              </button>
            ))}
          </div>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            {editableVersionId && diagramReady && diagramComponents.length > 0 && (view === 'assets' || view === 'threats') && (
              <button type="button" onClick={() => {
                setQuickComponentId(filters.component || diagramComponents[0]?.id || '');
                setQuickName('');
                setQuickAddOpen((open) => !open);
                setFeedback(null);
              }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1e293b] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#334155]">
                <Plus size={14} aria-hidden="true" /> {view === 'assets' ? t.quickAdd.asset : t.quickAdd.threat}
              </button>
            )}
            <label className="flex w-full items-center gap-2 rounded-md border border-[#ded9cf] bg-white px-3 py-1.5 sm:w-64">
              <Search size={16} className="shrink-0 text-[#6b6460]" />
              <input
                ref={searchInput}
                type="search"
                aria-label={t.search}
                placeholder={t.search}
                value={search}
                disabled={bulkPending}
                onChange={(event) => { clearBulkSelection(); setSearch(event.target.value); }}
                className="min-w-0 flex-1 text-sm"
              />
            </label>
          </div>
        </div>
        {editableVersionId && quickAddOpen && (view === 'assets' || view === 'threats') && diagramComponents.length > 0 && (
          <form className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-[#ded9cf] bg-white p-3 text-sm"
            onSubmit={(event) => { event.preventDefault(); void saveQuickEntry(); }}>
            <label className="grid gap-1 text-xs font-medium">
              {t.columns.component}
              <select value={quickComponentId || filters.component || diagramComponents[0]?.id || ''}
                disabled={quickSaving}
                onChange={(event) => setQuickComponentId(event.target.value)}
                className="rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm">
                {diagramComponents.map((comp) => <option key={comp.id} value={comp.id}>{comp.label}</option>)}
              </select>
            </label>
            <label className="grid min-w-48 flex-1 gap-1 text-xs font-medium">
              {t.quickAdd.name}
              <input value={quickName} maxLength={160} required disabled={quickSaving}
                onChange={(event) => setQuickName(event.target.value)}
                className="rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm" />
            </label>
            {view === 'assets' ? (
              <label className="grid gap-1 text-xs font-medium">
                {t.quickAdd.category}
                <select value={quickCategory} disabled={quickSaving}
                  onChange={(event) => setQuickCategory(event.target.value as AssetCategory)}
                  className="rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm">
                  {(['data', 'operational', 'privacy', 'safety', 'financial', 'functional', 'security', 'other'] as const).map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="grid gap-1 text-xs font-medium">
                {t.quickAdd.stride}
                <select value={quickStride} disabled={quickSaving}
                  onChange={(event) => setQuickStride(event.target.value as Threat['stride'])}
                  className="rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm">
                  {(['S', 'T', 'R', 'I', 'D', 'E'] as const).map((code) => <option key={code} value={code}>{code}</option>)}
                </select>
              </label>
            )}
            <div className="flex gap-2">
              <button type="submit" disabled={quickSaving || !quickName.trim()}
                className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#334155] disabled:opacity-50">
                {t.quickAdd.save}
              </button>
              <button type="button" disabled={quickSaving} onClick={() => setQuickAddOpen(false)}
                className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm hover:bg-[#eeeae4]">
                {t.cancel}
              </button>
            </div>
          </form>
        )}
        {bulkAvailable && editableVersionId && importOpen && (
          <RiskSpreadsheetImport diagramId={diagramId} versionId={editableVersionId} onClose={() => setImportOpen(false)} />
        )}
        {view !== 'requirements' && (
          <>
            <fieldset disabled={bulkPending} className="mb-3 flex min-w-0 flex-wrap items-start gap-2">
              <legend className="sr-only">{t.filters.group}</legend>
              {(rows.length > 0 || filtered) && (
                <AssessmentTableFilters key={`filters-${view}`} rows={rows} view={view} t={t} filters={filters} locale={locale}
                  onChange={(next) => {
                    clearBulkSelection();
                    setFilters(next);
                  }} />
              )}
              <AssessmentSavedViews key={view} prefix={assessmentViewStoragePrefix(userId, diagramId, view)}
                labels={t.savedViews} selection={{ search, filters }}
                onApply={(saved) => {
                  clearBulkSelection();
                  setFilters(saved.filters);
                  setSearch(saved.search);
                }} />
            </fieldset>
            {filtered && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[#6b6460]">
                <p role="status">{t.filters.results(matchingRows.length, rows.length)}</p>
                {visibleRows.length > 0 && (
                  <button type="button" className="font-medium text-indigo-700 hover:underline"
                    disabled={bulkPending} onClick={resetFilters}>
                    {t.filters.clear}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {bulkAvailable && (
          <div className={selected.size ? 'mb-3 flex flex-wrap items-center gap-2 text-sm' : 'sr-only'}>
            <span role="status">{t.bulk.selected(selected.size)}</span>
            {selected.size > 0 && (
              <>
                <button type="button" className={reviewButton} disabled={Boolean(editing) || bulkOpen}
                  onClick={() => { setBulkOpen(true); setFeedback(null); }}>{t.bulk.title}</button>
                <button type="button" className={reviewButton} disabled={bulkPending} onClick={clearBulkSelection}>
                  {t.bulk.clearSelection}
                </button>
              </>
            )}
          </div>
        )}
        {bulkAvailable && bulkOpen && (
          <BulkRiskPlanningForm count={selected.size} projectId={projectId} pending={bulkPending}
            onCancel={() => setBulkOpen(false)} onSave={saveBulk} />
        )}
        {feedback && (
          <p role={feedback.error ? 'alert' : 'status'} className={cn('mb-3 text-sm', feedback.error ? 'text-red-700' : 'text-green-800')}>
            {feedback.text}
          </p>
        )}
        {view === 'risks' && diagramReady && target && !selectedRiskKey && !linkedKey && (
          <p role="status" className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {target.versionId === currentVersionId ? t.linkedMissing : t.linkedVersionChanged}
          </p>
        )}
        {view === 'requirements' ? (
          <ProductRequirementsPanel projectId={projectId} diagramId={diagramId} diagramName={diagramName}
            versionId={editableVersionId} workingVersionId={currentVersionId} requirements={requirements}
            measures={summary.measures} risks={diagramReady ? summary.risks : []} query={query} onChange={onRequirementsChange}
            onOpenRisk={(risk) => {
              selectView('risks');
              setSearch('');
              setSelectedRiskKey(rowKey({ id: risk.riskId, componentId: risk.componentId }));
            }} />
        ) : !diagramReady || visibleRows.length === 0 ? (
          <div className="rounded-lg border border-[#e5e1d8] bg-white p-6 text-center text-sm text-[#6b6460]">
            <p role="status">{!diagramReady ? t.loading : rows.length === 0 ? t.empty : t.noMatches}</p>
            {diagramReady && (filtered || editableVersionId) && (
              <button type="button" disabled={bulkPending} onClick={filtered ? resetFilters : onOpenDesign}
                className="mt-3 rounded-md border border-[#ded9cf] px-3 py-1.5 font-medium text-[#1e293b] hover:bg-[#eeeae4]">
                {filtered ? t.filters.clear : t.openArchitecture}
              </button>
            )}
          </div>
        ) : <div role="region" aria-label={t.tableLabel[tableView]} tabIndex={0}
          className="@container overflow-x-auto rounded-lg border border-[#e5e1d8] bg-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-700">
          <table className={cn('w-full text-left text-sm', view === 'threats' && 'table-fixed sm:table-auto')}>
            <thead className="border-b border-[#e5e1d8] bg-[#f4f1ec] text-xs text-[#6b6460]">
              <tr>
                {bulkAvailable && (
                  <th scope="col" className="px-3 py-3">
                    <input type="checkbox" ref={selectAll} aria-label={t.bulk.selectAll} title={t.bulk.selectAll}
                      checked={allMatchingSelected} disabled={!matchingRows.length || Boolean(editing) || bulkOpen}
                      onChange={(event) => updateSelection(matchingRows, event.target.checked)} />
                  </th>
                )}
                <th scope="col" className={cn('px-3 py-3', view === 'threats' && 'hidden sm:table-cell')}>{t.columns.component}</th>
                {columns.map((column, index) => (
                  <th key={column} scope="col" className={cn('px-3 py-3', view === 'threats' && index === 1 && 'hidden sm:table-cell')}>{column}</th>
                ))}
                <th scope="col" className={cn(view === 'threats' && 'w-28 sm:w-auto')}>
                  <span className="sr-only">{view === 'threats' ? t.threatReview.actions : t.rowActions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {tableRows.map(({ row, groupLabel, groupSize }) => {
                const key = rowKey(row);
                const linked = view === 'risks' && key === linkedKey;
                const risk = view === 'risks' ? risksByKey.get(key) : undefined;
                const threat = view === 'threats' ? threatsByKey.get(key) : undefined;
                const threatAction = threat && primaryThreatAction[threat.reviewStatus];
                const rejection = threat?.reviewStatus === 'rejected' ? threat.review?.rejection : undefined;
                const measure = view === 'measures' ? measuresByKey.get(key) : undefined;
                const measureRisk = measure?.riskId ? risksByKey.get(rowKey({ componentId: measure.componentId, id: measure.riskId })) : undefined;
                const linkedRisks = view === 'assets' ? risksByAsset.get(key)?.map(({ risk }) => risk)
                  : measureRisk ? [measureRisk] : undefined;
                const linkable = measure && !measure.riskAccepted && measure.status !== 'risk-accepted';
                return (
                  <Fragment key={key}>
                    {groupLabel !== null && (
                      <tr className="bg-[#f4f1ec] text-xs text-[#3d3a36]">
                        <th scope="row" colSpan={columns.length + extraColumns} className="px-3 py-2 font-semibold">
                          <span className="sticky left-3 inline-block max-w-[calc(100vw-4rem)] break-words">
                            {groupLabel} <span className="font-normal tabular-nums">({groupSize})</span>
                          </span>
                        </th>
                      </tr>
                    )}
                    <tr ref={linked ? linkedRow : undefined} tabIndex={linked ? -1 : undefined} aria-current={linked ? true : undefined}
                      className={cn('hover:bg-[#faf9f7]', linked && 'bg-indigo-50 hover:bg-indigo-50')}>
                      {bulkAvailable && (
                        <td className="px-3 py-2.5">
                          <input type="checkbox" aria-label={t.bulk.selectRisk(row.componentLabel, row.cells[0])}
                            checked={selected.has(key)} disabled={Boolean(editing) || bulkOpen}
                            onChange={(event) => updateSelection([row], event.target.checked)} />
                        </td>
                      )}
                        <th scope="row" className={cn('px-3 py-2.5 font-medium', threat && 'hidden sm:table-cell')}>{row.componentLabel}</th>
                        {row.cells.map((cell, index) => (
                          <td key={columns[index]} className={cn('px-3 py-2.5', threat && 'break-words', threat && index === 1 && 'hidden sm:table-cell')}>
                            {threat && index === 0 && (
                              <span className="block text-xs text-[#6b6460] sm:hidden">{row.componentLabel} · {threat.threat.stride}</span>
                            )}
                            {risk && columns[index] === rt.title && risk.securityRequirementIds?.length ? (
                              <ul className="space-y-0.5">
                                {requirementsForRisk(key).map(({ id, requirement, label }) => (
                                  <li key={id}>{requirement ? (
                                    <button type="button" className="text-left text-indigo-700 hover:underline" onClick={() => {
                                      selectView('requirements');
                                      setSearch(requirementCode(requirement.number));
                                    }}>
                                      {label}
                                    </button>
                                  ) : <span className="text-amber-800">{label}</span>}</li>
                                ))}
                              </ul>
                            ) : columns[index] === t.treatment.linkedRisks && linkedRisks?.length ? (
                              <ul className="space-y-0.5">
                                {linkedRisks.map((linkedRisk) => (
                                  <li key={rowKey(linkedRisk)}>
                                    <button type="button" className="text-left text-indigo-700 hover:underline" onClick={() => {
                                      selectView('risks');
                                      setSearch('');
                                      setSelectedRiskKey(rowKey(linkedRisk));
                                    }}>{linkedRisk.threatName ?? '—'}</button>
                                  </li>
                                ))}
                              </ul>
                            ) : risk && columns[index] === t.treatment.links ? (
                              <p className="min-w-32 whitespace-pre-line">{cell}</p>
                            ) : index === 2 && rejection ? (
                              <div className="max-w-72 space-y-0.5">
                                <span className="font-medium">{t.threatReview.rejected}</span>
                                <p className="break-words text-[#5b5550]">{rejection.reason}</p>
                                <p className="text-xs text-[#6b6460]">{rejection.reviewedBy} · {rejection.reviewedAt.slice(0, 10)}</p>
                              </div>
                            ) : cell}
                          </td>
                        ))}
                        <td className={cn('py-2.5 text-right', threat ? 'px-2 sm:px-3' : 'whitespace-nowrap px-3')}>
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {risk && editableVersionId && (
                              <button
                                type="button"
                                disabled={editing !== null || bulkOpen}
                                onClick={(event) => {
                                  editTrigger.current = event.currentTarget;
                                  setEditing(key);
                                  setRiskPanelTab('form');
                                  setHistoryRisk(null);
                                  setReviewingRisk(null);
                                  setFeedback(null);
                                }}
                                className={primaryRowButton}
                              >
                                <Pencil size={14} /> {t.edit}
                              </button>
                            )}
                            {risk && !editableVersionId && (
                              <button type="button" aria-expanded={historyRisk === key} disabled={editing !== null || bulkOpen}
                                className={reviewButton} onClick={() => { setReviewingRisk(null); setHistoryRisk(historyRisk === key ? null : key); }}>
                                {historyT.open}
                              </button>
                            )}
                            {risk && !editableVersionId && risk.residualRisk && currentVersionId && (
                              <button type="button" aria-expanded={reviewingRisk === key} disabled={editing !== null || bulkOpen}
                                className={reviewButton} onClick={() => { setHistoryRisk(null); setReviewingRisk(reviewingRisk === key ? null : key); }}>
                                {residualReviewT.title}
                              </button>
                            )}
                            {linkable && editableVersionId && (
                              <button
                                type="button"
                                disabled={editing !== null}
                                onClick={(event) => {
                                  editTrigger.current = event.currentTarget;
                                  setEditing(key);
                                  setFeedback(null);
                                }}
                                className={primaryRowButton}
                              >
                                <Link2 size={14} /> {vt.edit}
                              </button>
                            )}
                            {threat && threatAction && editableVersionId && (
                              <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                <button type="button" className={reviewButton} disabled={reviewPending || Boolean(threatForm)}
                                  onClick={() => openThreatReview(threat, threatAction)}>{t.threatReview[threatAction]}</button>
                                {threat.reviewStatus === 'draft' && (
                                  <button type="button" className={reviewButton} disabled={reviewPending || Boolean(threatForm)}
                                    onClick={() => openThreatReview(threat, 'reject')}>{t.threatReview.reject}</button>
                                )}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenComponent(row.componentId, tableView)}
                              aria-label={threat ? t.openInCanvas : undefined} title={threat ? t.openInCanvas : undefined}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4]"
                            >
                              {!threat && t.openInCanvas} <ArrowUpRight size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {threat && threatForm?.key === key && (
                        <tr>
                          <td colSpan={columns.length + extraColumns}>
                            <div className="sticky left-0 w-[100cqw] max-w-full">
                              <ThreatReviewForm key={threatForm.action} action={threatForm.action} threat={threat.threat} pending={reviewPending}
                                onCancel={() => setThreatForm(null)}
                                onSave={(review) => reviewThreat(threat, review, threatForm.revision)} />
                            </div>
                          </td>
                        </tr>
                      )}
                      {risk && editableVersionId && editing === key && (
                        <tr className="bg-[#faf9f7]">
                          <td colSpan={columns.length + extraColumns}>
                            <section ref={inlineEditor} tabIndex={-1} aria-label={t.edit}
                              className="sticky left-0 w-[100cqw] max-w-full focus:outline-none">
                              <div className="flex flex-wrap items-center gap-1 border-b border-[#e5e1d8] bg-white px-4 py-2">
                                <button type="button" aria-pressed={riskPanelTab === 'form'} onClick={() => setRiskPanelTab('form')}
                                  className={cn('rounded-md px-2.5 py-1 text-xs font-medium',
                                    riskPanelTab === 'form' ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#eeeae4]')}>
                                  {t.assessmentTab}
                                </button>
                                <button type="button" aria-pressed={riskPanelTab === 'history'} onClick={() => setRiskPanelTab('history')}
                                  className={cn('rounded-md px-2.5 py-1 text-xs font-medium',
                                    riskPanelTab === 'history' ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#eeeae4]')}>
                                  {historyT.open}
                                </button>
                                {risk.residualRisk && currentVersionId && (
                                  <button type="button" aria-pressed={riskPanelTab === 'residual'} onClick={() => setRiskPanelTab('residual')}
                                    className={cn('rounded-md px-2.5 py-1 text-xs font-medium',
                                      riskPanelTab === 'residual' ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#eeeae4]')}>
                                    {residualReviewT.title}
                                  </button>
                                )}
                                <button type="button" aria-pressed={riskPanelTab === 'ai'} onClick={() => setRiskPanelTab('ai')}
                                  className={cn('rounded-md px-2.5 py-1 text-xs font-medium',
                                    riskPanelTab === 'ai' ? 'bg-indigo-700 text-white' : 'text-indigo-800 hover:bg-indigo-50')}>
                                  {ai.title}
                                </button>
                                {riskPanelTab !== 'form' && (
                                  <button type="button" onClick={() => { closeEditor(); setFeedback(null); }}
                                    className="ml-auto rounded-md border border-[#ded9cf] px-2.5 py-1 text-xs font-medium text-[#1e293b] hover:bg-[#eeeae4]">
                                    {t.cancel}
                                  </button>
                                )}
                              </div>
                              {riskPanelTab === 'form' && (
                                <RiskAssessmentForm risk={risk} projectId={projectId} requirements={requirements}
                                  assets={assetsByComponent.get(risk.componentId) ?? []}
                                  onSave={(expected, edit, newMeasure) => save(row, expected, edit, newMeasure)}
                                  onCancel={() => { closeEditor(); setFeedback(null); }} />
                              )}
                              {riskPanelTab === 'history' && (
                                <RiskAssessmentHistory diagramId={diagramId} target={{ componentId: risk.componentId, riskId: risk.id }} />
                              )}
                              {riskPanelTab === 'residual' && risk.residualRisk && currentVersionId && (
                                <ResidualRiskReviewPanel key={currentVersionId} diagramId={diagramId} versionId={currentVersionId}
                                  componentId={risk.componentId} riskId={risk.id}
                                  assessmentKey={JSON.stringify([risk.likelihood, risk.impact, risk.residualRisk, risk.decisionEvidence, risk.ownerUserId])} />
                              )}
                              {riskPanelTab === 'ai' && (
                                <div className="p-4">
                                  <RiskAiReview target={{ diagramId, versionId: editableVersionId, componentId: risk.componentId, riskId: risk.id }} />
                                </div>
                              )}
                            </section>
                          </td>
                        </tr>
                      )}
                      {risk && historyRisk === key && !editing && (
                        <tr><td colSpan={columns.length + extraColumns}>
                          <div className="sticky left-0 w-[100cqw] max-w-full">
                            <RiskAssessmentHistory diagramId={diagramId} target={{ componentId: risk.componentId, riskId: risk.id }} />
                          </div>
                        </td></tr>
                      )}
                      {risk && reviewingRisk === key && !editing && currentVersionId && (
                        <tr><td colSpan={columns.length + extraColumns}>
                          <div className="sticky left-0 w-[100cqw] max-w-full">
                            <ResidualRiskReviewPanel key={currentVersionId} diagramId={diagramId} versionId={currentVersionId}
                              componentId={risk.componentId} riskId={risk.id}
                              assessmentKey={JSON.stringify([risk.likelihood, risk.impact, risk.residualRisk, risk.decisionEvidence, risk.ownerUserId])} />
                          </div>
                        </td></tr>
                      )}
                      {linkable && editableVersionId && editing === key && (
                        <tr className="bg-[#faf9f7]">
                          <td colSpan={columns.length + extraColumns}>
                            <section ref={inlineEditor} tabIndex={-1} aria-label={vt.edit}
                              className="sticky left-0 w-[100cqw] max-w-full focus:outline-none">
                              <MeasureLinksForm
                                testIds={measure.securityTestIds ?? []}
                                tests={testsByComponent.get(row.componentId) ?? []}
                                requirementIds={measure.securityRequirementIds ?? []}
                                requirements={requirements}
                                onSave={(expected, selected) => saveLinks(row, expected, selected)}
                                onCancel={() => { closeEditor(); setFeedback(null); }}
                                onOpenTests={() => onOpenComponent(row.componentId, 'security-tests')}
                              />
                            </section>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
            </tbody>
          </table>
        </div>}
      </div>
    </main>
  );
}
