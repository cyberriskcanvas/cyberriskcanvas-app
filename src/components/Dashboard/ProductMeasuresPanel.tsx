'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, History, MessageSquare, Pencil, RefreshCw, Search } from 'lucide-react';
import { getProductMeasureWorklist, saveMeasurePlanning } from '@/actions/measurePlanning';
import { useLocalDay } from '@/hooks/useLocalDay';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useMeasureDiscussionT } from '@/i18n/measureDiscussion';
import { useVerificationT } from '@/i18n/verification';
import {
  matchingWorkFilters, measureCanvasHref, measurePlanningRevision, measurePlanStatus, measureStatuses, measureTargetKey, measureWorkFilters,
  type MeasurePlanning, type MeasurePlanningState, type MeasureTarget, type MeasureWorkFilter, type MeasureWorkItem,
} from '@/utils/measurePlanning';
import { cn } from '@/utils/cn';
import { measureExportRow } from '@/utils/measureExport';
import type { MeasureReleaseBundleRow } from '@/utils/measureReleaseBundle';
import type { MeasureReviewStatus, MeasureReviewTarget } from '@/utils/measureReview';
import { measureVerificationStatus } from '@/utils/measureVerification';
import { MeasurePlanForm } from './MeasurePlanForm';
import { MeasureCsvButton } from './MeasureCsvButton';
import { MeasureHistoryDialog } from './MeasureHistoryDialog';
import { MeasureJiraDialog } from './MeasureJiraDialog';
import type { MeasureJiraLink } from '@/utils/measureJira';
import { useMeasureJiraT } from '@/i18n/measureJira';
import { MeasureDiscussionDialog } from './MeasureDiscussionDialog';
import { MeasureReleaseBundleButton } from './MeasureReleaseBundleButton';
import { MeasureReleasePdfButton } from './MeasureReleasePdfButton';
import { MeasureVerificationDialog } from './MeasureVerificationDialog';
import { MeasureVerificationSummary } from './MeasureVerificationSummary';
import { MeasurePlanDialog } from './MeasurePlanDialog';
import { MeasureBoard } from './MeasureBoard';
import { MeasureDeadline } from './MeasureDeadline';
import { MeasureAssignee } from './MeasureAssignee';
import { isMeasureEscalated, measureDeadlineAttention, measureDeadlineWindow } from '@/utils/measureDeadlines';

type WorklistResult = Awaited<ReturnType<typeof getProductMeasureWorklist>>;
type ProductMeasure = NonNullable<WorklistResult['list']>['items'][number];
const pageSize = 25;
const standardFilters = measureWorkFilters.filter((value) => value !== 'escalated');
const buttonClass = 'inline-flex items-center gap-1.5 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm hover:bg-[#f4f1ec] disabled:opacity-50';
const statusClass: Record<MeasurePlanning['status'], string> = {
  open: 'bg-red-50 text-red-700', 'in-progress': 'bg-amber-50 text-amber-800',
  mitigated: 'bg-green-50 text-green-800', 'risk-accepted': 'bg-orange-50 text-orange-800',
};
const rowKey = measureTargetKey;

function updatePlan(item: ProductMeasure, plan: MeasurePlanningState): ProductMeasure {
  const verification = plan.riskAccepted ? 'not-applicable'
    : measureVerificationStatus(item.verificationTests, plan.status === 'mitigated');
  const reviewChanged = item.reviewStatus !== 'none' && (item.plan.status !== plan.status || item.plan.riskAccepted !== plan.riskAccepted ||
    item.plan.ownerUserId !== plan.ownerUserId || item.plan.owner !== plan.owner || item.plan.deputy?.userId !== plan.deputy?.userId);
  return { ...item, plan, verification, reviewStatus: reviewChanged ? 'stale' : item.reviewStatus };
}

export function ProductMeasuresPanel({ projectId, projectName, initialFilter, target, versionId, onVersionChange, board, onViewChange, requestedComment }: {
  projectId: string;
  projectName: string;
  initialFilter: MeasureWorkFilter;
  target: MeasureTarget | null;
  versionId: string;
  onVersionChange: (id: string) => void;
  board: boolean;
  onViewChange: (board: boolean) => void;
  requestedComment?: string;
}) {
  const { t, language } = useMeasurePlanningT();
  const currentDay = useLocalDay();
  const vt = useVerificationT();
  const { t: discussionT } = useMeasureDiscussionT();
  const { t: jiraT } = useMeasureJiraT();
  const [versions, setVersions] = useState<WorklistResult['versions']>([]);
  const [worklist, setWorklist] = useState<WorklistResult['list']>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(initialFilter);
  const [status, setStatus] = useState<MeasurePlanning['status'] | ''>('');
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savePending = useRef(false);
  const [historyItem, setHistoryItem] = useState<MeasureWorkItem | null>(null);
  const [jiraItem, setJiraItem] = useState<ProductMeasure | null>(null);
  const [discussion, setDiscussion] = useState<{ item: MeasureWorkItem; focusId?: string } | null>(null);
  const [verificationItem, setVerificationItem] = useState<ProductMeasure | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const linkedRow = useRef<HTMLTableRowElement>(null);
  const didFocus = useRef(false);
  const openedMention = useRef<string | undefined>(undefined);
  const busy = editing !== null || saving;

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setLoadError(false);
    setFeedback(null);
    setEditing(null);
    setPage(null);
    setHistoryItem(null);
    setJiraItem(null);
    setDiscussion(null);
    setVerificationItem(null);
    getProductMeasureWorklist(projectId, versionId || undefined).then((result) => {
      if (!ignore) {
        setVersions(result.versions);
        setWorklist(result.list);
      }
    }).catch(() => {
      if (!ignore) { setLoadError(true); setWorklist(null); }
    }).finally(() => {
      if (!ignore) setLoading(false);
    });
    return () => { ignore = true; };
  }, [projectId, refresh, versionId]);

  const frozen = worklist?.version.status === 'frozen';
  const frozenDate = worklist?.version.frozenAt;
  const today = frozen && frozenDate ? frozenDate.toISOString().slice(0, 10) : currentDay;
  const deadlineWindow = useMemo(() => measureDeadlineWindow(today), [today]);
  const dateFormat = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const counts = { all: 0, mine: 0, overdue: 0, dueSoon: 0, verification: 0, unassigned: 0, review: 0, escalated: 0 };
  const entries = useMemo(() => (worklist?.items ?? []).map((item) => {
    const filters = matchingWorkFilters(item, worklist?.userId ?? '', deadlineWindow.today, deadlineWindow.upcoming, worklist?.canEdit);
    if (!frozen && item.reviewStatus === 'pending') filters.push('review');
    const attention = frozen ? null : measureDeadlineAttention(
      { status: measurePlanStatus(item.plan), dueDate: item.plan.dueDate }, deadlineWindow, filters.includes('unassigned'),
    );
    if (isMeasureEscalated(attention)) filters.push('escalated');
    return { item, filters, attention };
  }).sort((a, b) => Number(b.filters.includes('escalated')) - Number(a.filters.includes('escalated')) ||
    Number(b.filters.includes('overdue')) - Number(a.filters.includes('overdue')) ||
    (a.item.plan.dueDate ?? '9999-12-31').localeCompare(b.item.plan.dueDate ?? '9999-12-31') ||
    a.item.title.localeCompare(b.item.title)), [worklist, frozen, deadlineWindow]);
  entries.forEach((entry) => entry.filters.forEach((key) => { counts[key] += 1; }));
  const resolved = entries.filter(({ item }) => item.plan.riskAccepted || item.plan.status === 'mitigated').length;
  const filters = standardFilters.filter((value) => {
    if (value === 'review') return !frozen && (counts.review > 0 || filter === value);
    return !frozen || (value !== 'mine' && (frozenDate || (value !== 'overdue' && value !== 'dueSoon')));
  });
  const currentFilter = filter === 'escalated' ? (frozen ? 'all' : filter) : filters.includes(filter) ? filter : 'all';
  const search = query.trim().toLocaleLowerCase();
  const filtered = entries.filter(({ item, filters }) => filters.includes(currentFilter) &&
    (!status || measurePlanStatus(item.plan) === status) &&
    [item.title, item.diagramName, item.componentLabel, item.plan.owner, item.plan.deputy?.name ?? '']
      .some((value) => value.toLocaleLowerCase().includes(search)));
  const linkedKey = target ? rowKey(target) : null;
  const updateReviewStatus = useCallback((scope: MeasureReviewTarget, reviewStatus: MeasureReviewStatus) => {
    setWorklist((current) => current?.version.id === scope.versionId ? ({
      ...current, items: current.items.map((row) => rowKey(row) === rowKey(scope) ? { ...row, reviewStatus } : row),
    }) : current);
  }, []);
  useEffect(() => {
    if (!requestedComment) { openedMention.current = undefined; return; }
    if (openedMention.current === requestedComment || loading || worklist?.version.id !== versionId) return;
    const item = worklist.items.find((candidate) => rowKey(candidate) === linkedKey);
    if (item) {
      openedMention.current = requestedComment;
      setDiscussion({ item, focusId: requestedComment });
    }
  }, [requestedComment, loading, worklist, versionId, linkedKey]);
  const linkedIndex = linkedKey ? filtered.findIndex(({ item }) => rowKey(item) === linkedKey) : -1;
  const initialPage = linkedIndex < 0 ? 0 : Math.floor(linkedIndex / pageSize);
  const shownPage = Math.min(page ?? initialPage, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  const start = shownPage * pageSize;
  const rows = filtered.slice(start, start + pageSize);
  const boardEditingItem = board && editing ? worklist?.items.find((item) => rowKey(item) === editing) : undefined;
  const release = worklist && frozen && !worklist.snapshotsMissing && worklist.version.id === versionId ? {
    projectName, number: worklist.version.number, label: worklist.version.label,
    frozenAt: worklist.version.frozenAt, diagramNamesMissing: worklist.diagramNamesMissing,
  } : null;

  function getReleaseRows(): MeasureReleaseBundleRow[] {
    if (!release) return [];
    return entries.map(({ item }) => ({
      ...measureExportRow(item, projectName, release.number), tests: item.verificationTests,
      diagramId: item.diagramId, componentId: item.componentId, measureId: item.measureId, evidenceFiles: item.evidenceFiles,
    }));
  }

  useEffect(() => {
    if (didFocus.current || !linkedRow.current) return;
    didFocus.current = true;
    linkedRow.current.focus({ preventScroll: true });
    linkedRow.current.scrollIntoView({ block: 'nearest' });
  }, [board, loading, linkedIndex, shownPage]);

  function edit(item: MeasureWorkItem) {
    setEditing(rowKey(item));
    setFeedback(null);
  }

  function updateJiraLink(item: ProductMeasure, jira: MeasureJiraLink | null) {
    setWorklist((current) => current && current.version.id === worklist?.version.id ? ({
      ...current, items: current.items.map((row) => rowKey(row) === rowKey(item) ? { ...row, jira } : row),
    }) : current);
  }

  async function save(item: MeasureWorkItem, expected: string, planning: MeasurePlanning) {
    if (!worklist?.canEdit || savePending.current) return false;
    savePending.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await saveMeasurePlanning({
        diagramId: item.diagramId, versionId: worklist.version.id, componentId: item.componentId,
        measureId: item.measureId, expected, planning,
      });
      if ('plan' in result) {
        setWorklist((current) => current?.version.id === worklist.version.id ? ({
          ...current, items: current.items.map((row) => rowKey(item) === rowKey(row) ? updatePlan(row, result.plan) : row),
        }) : current);
      }
      if (result.status !== 'invalid') setEditing(null);
      setFeedback({ text: t[result.status], error: result.status !== 'saved' });
      return 'plan' in result;
    } catch {
      setFeedback({ text: t.failed, error: true });
      return false;
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{t.title}</h2>
          {worklist && <p className="text-sm text-[#6b6460]">
            {frozen ? t.archive.heading(worklist.version.number, frozenDate ? dateFormat.format(frozenDate) : null)
              : t.version(worklist.version.number)}
          </p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {(versions.length > 0 || versionId) && (
            <label className="flex items-center gap-2 text-sm text-[#6b6460]">
              {t.archive.version}
              <select value={versions.some(({ id, status }) => id === versionId && status === 'active') ? '' : versionId}
                onChange={(event) => {
                  setLoading(true);
                  onVersionChange(event.target.value);
                }}
                disabled={loading || busy}
                className="max-w-56 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm text-[#1a1917]">
                <option value="">{t.archive.working(versions.find(({ status }) => status === 'active')?.number)}</option>
                {versions.filter(({ status }) => status === 'frozen').map(({ id, number, label }) => (
                  <option key={id} value={id}>{t.archive.release(number, label)}</option>
                ))}
                {versionId && !versions.some(({ id }) => id === versionId) && <option value={versionId}>{t.archive.unavailable}</option>}
              </select>
            </label>
          )}
          {worklist && <MeasureCsvButton
            className={buttonClass}
            count={filtered.length}
            disabled={loading || busy}
            product={{ name: projectName, versionNumber: worklist.version.number, frozen }}
            getRows={() => filtered.map(({ item }) => measureExportRow(item, projectName, worklist.version.number))}
          />}
          {release && <Fragment key={`${projectId}:${versionId}`}>
            <MeasureReleasePdfButton className={buttonClass} disabled={loading} release={release} getRows={getReleaseRows} />
            <MeasureReleaseBundleButton className={buttonClass} disabled={loading} release={release}
              projectId={projectId} versionId={versionId} getRows={getReleaseRows} />
          </Fragment>}
          <button type="button" onClick={() => setRefresh((value) => value + 1)} disabled={loading || busy} className={buttonClass}>
            <RefreshCw size={14} /> {t.reload}
          </button>
        </div>
      </header>
      {loading && <p role="status" className="text-sm text-[#6b6460]">{t.loading}</p>}
      {loadError && <p role="alert" className="text-sm text-red-700">{t.loadFailed}</p>}
      {!loading && !loadError && !worklist && <p className="text-sm text-[#6b6460]">{versionId ? t.archive.unavailable : t.inactive}</p>}
      {saving && !editing && <p role="status" className="text-sm text-[#6b6460]">{t.saving}</p>}
      {feedback && !boardEditingItem && <p role={feedback.error ? 'alert' : 'status'} className={cn('text-sm', feedback.error ? 'text-red-700' : 'text-green-800')}>{feedback.text}</p>}
      {!loading && worklist && <>
        {frozen && !worklist.snapshotsMissing && <p className="text-sm text-[#6b6460]">{t.archive.scope}</p>}
        {worklist.snapshotsMissing && <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{t.archive.missingSnapshots}</p>}
        {frozen && entries.some(({ item }) => item.verificationTests.some((test) => test.status === 'unknown')) && (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{t.archive.missingCi}</p>
        )}
        {linkedKey && linkedIndex < 0 && <p role="status" className="text-sm text-[#6b6460]">
          {entries.some(({ item }) => rowKey(item) === linkedKey) ? t.linkedFiltered : t.linkedMissing}
        </p>}
        {entries.length > 0 && <div>
          <div className="mb-1 text-xs text-[#6b6460]">{t.resolved(resolved, entries.length)}</div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#eeeae4]" aria-hidden="true">
            <div className="h-full bg-green-600" style={{ width: `${resolved / entries.length * 100}%` }} />
          </div>
        </div>}
        {!frozen && (counts.escalated > 0 || currentFilter === 'escalated') && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            <p>{t.deadlines.escalationCount(counts.escalated)}</p>
            <button type="button" aria-pressed={currentFilter === 'escalated'} disabled={busy}
              onClick={() => { setFilter(currentFilter === 'escalated' ? 'all' : 'escalated'); setPage(0); }}
              className={cn(buttonClass, currentFilter === 'escalated' && 'border-amber-700 font-semibold')}>
              {t.deadlines.escalations}
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {filters.map((value) => (
            <button key={value} type="button" aria-pressed={currentFilter === value} disabled={busy}
              onClick={() => { setFilter(value); setPage(0); }}
              className={cn('rounded-lg border px-3 py-2 text-left disabled:opacity-70', currentFilter === value
                ? 'border-[#1e293b] bg-[#1e293b] text-white' : 'border-[#e5e1d8] bg-white hover:bg-[#f4f1ec]')}>
              <span className="block text-lg font-semibold tabular-nums">{counts[value]}</span>
              <span className="text-xs font-medium">{frozen && (value === 'overdue' || value === 'dueSoon') ? t.archive[value] : t.filters[value]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex w-full items-center gap-2 rounded-md border border-[#ded9cf] bg-white px-3 py-1.5 sm:w-64">
            <Search size={16} className="shrink-0 text-[#6b6460]" />
            <input type="search" aria-label={t.search} placeholder={t.search} value={query} disabled={busy}
              onChange={(event) => { setQuery(event.target.value); setPage(0); }}
              className="min-w-0 flex-1 text-sm" />
          </label>
          <select aria-label={t.filterStatus} value={status} disabled={busy}
            onChange={(event) => { setStatus(event.target.value as typeof status); setPage(0); }}
            className="rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm">
            <option value="">{t.anyStatus}</option>
            {measureStatuses.map((value) => <option key={value} value={value}>{t.statuses[value]}</option>)}
          </select>
          <div role="group" aria-label={t.views.label} className="ml-auto flex items-center rounded-md border border-[#ded9cf] bg-white p-0.5">
            {[false, true].map((value) => (
              <button key={String(value)} type="button" aria-pressed={board === value} disabled={busy}
                onClick={() => { if (board !== value) onViewChange(value); }}
                className={cn('rounded px-2.5 py-1 text-sm font-medium disabled:opacity-60', board === value
                  ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#f4f1ec]')}>
                {value ? t.views.board : t.views.list}
              </button>
            ))}
          </div>
        </div>
        {board && (filtered.length ? (
          <MeasureBoard entries={filtered} linkedKey={linkedKey} canEdit={worklist.canEdit} frozen={frozen}
            canSyncJira={worklist.canSyncJira} onJira={setJiraItem}
            showOverdue={!frozen || !!frozenDate} disabled={busy} dateFormat={dateFormat}
            onMove={(item, next) => save(item, measurePlanningRevision(item.plan), { ...item.plan, status: next })}
            onEdit={edit} onHistory={setHistoryItem} onVerification={setVerificationItem}
            onDiscussion={(item) => setDiscussion({ item })} />
        ) : !worklist.snapshotsMissing && <p className="rounded-lg border border-[#e5e1d8] bg-white p-6 text-center text-sm text-[#6b6460]">
          {entries.length ? t.noMatches : t.noMeasures}
        </p>)}
        {!board && <>
        <div className="overflow-x-auto rounded-lg border border-[#e5e1d8] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f4f1ec] text-xs text-[#6b6460]">
              <tr>{[t.measure, t.component, t.owner, t.dueDate, t.status, vt.title]
                .map((label) => <th key={label} scope="col" className="whitespace-nowrap px-3 py-2.5">{label}</th>)}
                <th scope="col" className="sr-only">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {rows.map(({ item, filters, attention }) => {
                const key = rowKey(item);
                const linked = key === linkedKey;
                const planStatus = measurePlanStatus(item.plan);
                const archivedOverdue = !!(frozen && frozenDate && filters.includes('overdue'));
                return (
                  <Fragment key={key}>
                    <tr ref={linked ? linkedRow : undefined} tabIndex={linked ? -1 : undefined}
                      aria-current={linked ? true : undefined}
                      className={cn('hover:bg-[#faf9f7]', linked && 'bg-indigo-50 hover:bg-indigo-50')}>
                      <th scope="row" className="px-3 py-2.5 font-medium">{item.title}</th>
                      <td className="px-3 py-2.5">{item.componentLabel}<span className="block text-xs text-[#6b6460]">{item.diagramName}</span>
                        {item.jira && <button type="button" disabled={busy} onClick={() => setJiraItem(item)}
                          className="mt-1 block break-words text-left text-xs font-medium text-indigo-700 hover:underline disabled:opacity-50">
                          {item.jira.issueKey} · {item.jira.issueStatus}
                        </button>}
                      </td>
                      <td className="px-3 py-2.5"><MeasureAssignee plan={item.plan} dateFormat={dateFormat} /></td>
                      <td className="min-w-32 px-3 py-2.5">
                        <MeasureDeadline dueDate={item.plan.dueDate} attention={attention} archivedOverdue={archivedOverdue} dateFormat={dateFormat} />
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', statusClass[planStatus])}>{t.statuses[planStatus]}</span>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <MeasureVerificationSummary item={item} onOpen={() => setVerificationItem(item)} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs">
                        <div className="flex flex-wrap justify-end gap-2">
                          {worklist.canSyncJira && !item.jira && <button type="button" disabled={busy} onClick={() => setJiraItem(item)}
                            className="font-medium text-indigo-700 hover:underline disabled:opacity-50">{jiraT.title}</button>}
                          {worklist.canEdit && <button type="button" disabled={busy}
                            onClick={() => edit(item)}
                            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline disabled:opacity-50">
                            <Pencil size={14} /> {t.edit}
                          </button>}
                          <button type="button" disabled={busy} onClick={() => setDiscussion({ item })}
                            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline disabled:opacity-50">
                            <MessageSquare size={14} /> {discussionT.title}
                          </button>
                          {!frozen && <>
                            <button type="button" disabled={busy} onClick={() => setHistoryItem(item)}
                              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline disabled:opacity-50">
                              <History size={14} /> {t.history.open}
                            </button>
                            <Link href={measureCanvasHref(item)}
                              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline">
                              {t.openCanvas} <ArrowUpRight size={14} />
                            </Link>
                          </>}
                        </div>
                      </td>
                    </tr>
                    {editing === key && (
                      <tr className="bg-[#faf9f7]"><td colSpan={7}>
                        <MeasurePlanForm plan={item.plan} assignees={worklist.assignees}
                          onSave={async (expected, planning) => { await save(item, expected, planning); }} onCancel={() => setEditing(null)} />
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
              {rows.length === 0 && !worklist.snapshotsMissing && <tr><td colSpan={7} className="p-6 text-center text-[#6b6460]">{entries.length ? t.noMatches : t.noMeasures}</td></tr>}
            </tbody>
          </table>
        </div>
        {filtered.length > pageSize && <nav className="flex items-center justify-between gap-2 text-sm">
          <button type="button" disabled={shownPage === 0 || busy} onClick={() => setPage(shownPage - 1)} className={buttonClass}>{t.back}</button>
          <span>{t.page(start + 1, start + rows.length, filtered.length)}</span>
          <button type="button" disabled={start + rows.length >= filtered.length || busy} onClick={() => setPage(shownPage + 1)} className={buttonClass}>{t.next}</button>
        </nav>}
        </>}
      </>}
      {!loading && worklist && boardEditingItem && (
        <MeasurePlanDialog key={rowKey(boardEditingItem)} item={boardEditingItem} assignees={worklist.assignees} saving={saving}
          error={feedback?.error ? feedback.text : undefined} onClose={() => setEditing(null)}
          onSave={async (expected, planning) => { await save(boardEditingItem, expected, planning); }} />
      )}
      {historyItem && <MeasureHistoryDialog key={rowKey(historyItem)} item={historyItem} onClose={() => setHistoryItem(null)} />}
      {!loading && worklist && jiraItem && (
        <MeasureJiraDialog item={jiraItem}
          target={{ projectId, versionId: worklist.version.id, diagramId: jiraItem.diagramId, componentId: jiraItem.componentId, measureId: jiraItem.measureId }}
          versionLabel={frozen ? t.archive.release(worklist.version.number, worklist.version.label) : t.archive.working(worklist.version.number)}
          canSync={worklist.canSyncJira} canEdit={worklist.canEdit}
          onChange={(link) => updateJiraLink(jiraItem, link)} onClose={() => setJiraItem(null)} />
      )}
      {!loading && worklist && discussion && (
        <MeasureDiscussionDialog key={JSON.stringify([worklist.version.id, rowKey(discussion.item), discussion.focusId])}
          item={discussion.item} projectId={projectId} versionId={worklist.version.id} focusId={discussion.focusId}
          versionLabel={frozen ? t.archive.release(worklist.version.number, worklist.version.label) : t.archive.working(worklist.version.number)}
          onClose={() => setDiscussion(null)} />
      )}
      {!loading && worklist && verificationItem && (
        <MeasureVerificationDialog item={verificationItem} projectId={projectId}
          versionId={worklist.version.id} frozen={frozen} onReviewStatus={updateReviewStatus} onClose={() => setVerificationItem(null)}
          versionLabel={frozen ? t.archive.release(worklist.version.number, worklist.version.label) : t.archive.working(worklist.version.number)} />
      )}
    </section>
  );
}
