'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getProjectVersions } from '@/actions/baselines';
import { compareProjectVersions } from '@/actions/versionComparison';
import { useVersionComparisonT, type VersionComparisonT } from '@/i18n/versionComparison';
import { useVerificationT } from '@/i18n/verification';
import { measureWorklistHref } from '@/utils/measurePlanning';
import { riskAssessmentHref } from '@/utils/riskAssessment';
import { changeCategories, changeKinds, riskTreatmentField, type ChangeKind, type VersionChange } from '@/utils/projectVersionDiff';
import {
  comparisonVersionLabel, comparisonWarnings, filterVersionChanges, presentVersionField,
  readVersionComparisonFilters, versionComparisonFilterFragment, type VersionComparisonFilters,
} from '@/utils/versionComparisonPresentation';
import { cn } from '@/utils/cn';
import { VersionComparisonExportButtons } from './VersionComparisonExportButtons';

type Version = Awaited<ReturnType<typeof getProjectVersions>>[number];
type Result = Extract<Awaited<ReturnType<typeof compareProjectVersions>>, { status: 'ok' }> & { comparedAt: Date };
const pageSize = 25;
const emptyFilters: VersionComparisonFilters = { category: '', kind: '', query: '' };
const emptyChanges: VersionChange[] = [];
const fieldClass = 'mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';
const buttonClass = 'rounded-md border border-[#ded9cf] bg-white px-3 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const kindColor: Record<ChangeKind, string> = {
  added: 'bg-green-100 text-green-800', removed: 'bg-red-100 text-red-800', modified: 'bg-amber-100 text-amber-800',
};

function ChangeRow({ change, t, verification, dashboardDiagramId, base, target }: {
  change: VersionChange; t: VersionComparisonT; verification: ReturnType<typeof useVerificationT>;
  dashboardDiagramId: string; base: Result['base']; target: Result['target'];
}) {
  const { measure } = change;

  return (
    <details className="border-b border-[#eeeae4] last:border-0">
      <summary className="cursor-pointer px-3 py-2.5 text-sm hover:bg-[#faf9f7]">
        <span className={cn('mr-2 rounded px-1.5 py-0.5 text-xs font-medium', kindColor[change.kind])}>
          {t.kinds[change.kind]}
        </span>
        <span className="font-medium">{change.label}</span>
        <span className="ml-2 text-xs text-[#6b6460]">{t.categories[change.category]}{change.location && <> · {change.location}</>}</span>
      </summary>
      <dl className="grid gap-2 bg-[#faf9f7] px-4 py-3 text-xs sm:grid-cols-2">
        {change.fields.map((field) => {
          const { label, before, after } = presentVersionField(change.category, field, t, verification);
          const linkChange = change.kind === 'modified' && riskTreatmentField(field.name)
            ? !field.before ? 'added' : !field.after ? 'removed' : null
            : null;
          return (
            <div key={field.name} className="min-w-0">
              <dt className="font-semibold">{label}</dt>
              {linkChange ? (
                <dd className="mt-0.5 break-words">
                  <span className={cn('mr-1 rounded px-1 py-0.5 font-medium', kindColor[linkChange])}>{t.kinds[linkChange]}</span>
                  {linkChange === 'added' ? after : before}
                </dd>
              ) : (
                <dd className="mt-0.5 break-words">
                  {change.kind !== 'added' && before}
                  {change.kind === 'modified' && <span className="px-1 text-[#6b6460]">→</span>}
                  {change.kind !== 'removed' && after}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      {measure && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 bg-[#faf9f7] px-4 pb-3 text-xs">
          {(change.kind === 'added' ? [target] : change.kind === 'removed' ? [base] : [base, target]).map((version) => (
            <Link key={version.id}
              href={measureWorklistHref(measure, { dashboardDiagramId, versionId: version.id })}
              className="font-medium text-indigo-700 hover:underline">
              {t.openMeasure(version.number)}
            </Link>
          ))}
        </div>
      )}
    </details>
  );
}

export function VersionComparisonPanel({ projectId, projectName, dashboardDiagramId }: {
  projectId: string; projectName: string; dashboardDiagramId: string;
}) {
  const t = useVersionComparisonT();
  const verification = useVerificationT();
  const searchParams = useSearchParams();
  const savedBase = searchParams.get('base') ?? '';
  const savedTarget = searchParams.get('target') ?? '';
  const fieldId = useId();
  const [versions, setVersions] = useState<Version[]>([]);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<'failed' | 'invalid' | 'changed' | null>(null);
  const [draft, setDraft] = useState<{ baseId: string; targetId: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(0);

  useEffect(() => {
    function restoreFilters() {
      setFilters(readVersionComparisonFilters(window.location.hash));
      setPage(0);
    }
    restoreFilters();
    window.addEventListener('hashchange', restoreFilters);
    return () => window.removeEventListener('hashchange', restoreFilters);
  }, []);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);
    setResult(null);
    getProjectVersions(projectId).then((list) => {
      if (ignore) return;
      setVersions(list);
    }).catch(() => {
      if (!ignore) setError('failed');
    }).finally(() => {
      if (!ignore) setLoading(false);
    });
    return () => { ignore = true; };
  }, [projectId, reload]);

  useEffect(() => {
    let ignore = false;
    setDraft(null);
    setResult(null);
    setPage(0);
    if (loading || versions.length < 2 || !savedBase || !savedTarget) {
      setComparing(false);
      return;
    }

    setComparing(true);
    setError(null);
    compareProjectVersions(projectId, savedBase, savedTarget).then((selected) => {
      if (ignore) return;
      if (selected.status === 'ok') setResult({ ...selected, comparedAt: new Date() });
      else setError(selected.status === 'version-changed' ? 'changed' : 'invalid');
    }).catch(() => {
      if (!ignore) setError('failed');
    }).finally(() => {
      if (!ignore) setComparing(false);
    });
    return () => { ignore = true; };
  }, [projectId, savedBase, savedTarget, attempt, loading, versions]);

  const baseId = draft?.baseId ?? (versions.find(({ id }) => id === savedBase) ?? versions.at(-2))?.id ?? '';
  const targetId = draft?.targetId ?? (versions.find(({ id }) => id === savedTarget) ?? versions.at(-1))?.id ?? '';

  function compare() {
    if (!baseId || !targetId || baseId === targetId || comparing) return;
    if (baseId === savedBase && targetId === savedTarget) {
      setAttempt((value) => value + 1);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set('base', baseId);
    params.set('target', targetId);
    window.history.replaceState(null, '', `?${params}${window.location.hash}`);
  }

  function updateFilters(next: VersionComparisonFilters) {
    setFilters(next);
    setPage(0);
    const url = new URL(window.location.href);
    // Keep search input out of HTTP requests to the dashboard.
    url.hash = versionComparisonFilterFragment(next);
    if (url.href !== window.location.href) window.history.replaceState(null, '', url.href);
  }

  const available = result?.comparison;
  const workingVersion = result && [result.base, result.target].find((version) => version.status === 'active');
  const warnings = result ? comparisonWarnings(result.comparison, result.base, result.target, t) : [];
  const changes = available?.changes ?? emptyChanges;
  const { category, kind, query } = filters;
  const hasFilters = Boolean(category || kind || query);
  const filtered = useMemo(() => filterVersionChanges(changes, filters, t, verification), [changes, filters, t, verification]);
  const start = page * pageSize;
  const shown = filtered.slice(start, start + pageSize);

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      {loading && <p role="status" className="text-sm text-[#6b6460]">{t.loading}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{t[error]}</p>}
      {!loading && versions.length < 2 && !error && <p className="text-sm text-[#6b6460]">{t.unavailable}</p>}
      {!loading && versions.length >= 2 && (
        <form className="grid items-end gap-3 rounded-lg border border-[#e5e1d8] bg-white p-4 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(event) => { event.preventDefault(); compare(); }}>
          <div>
            <label htmlFor={`${fieldId}-base`} className="text-sm font-medium">{t.base}</label>
            <select id={`${fieldId}-base`} className={fieldClass} value={baseId} disabled={comparing}
              onChange={(event) => { setDraft({ baseId: event.target.value, targetId }); setResult(null); }}>
              {versions.map((version) => <option key={version.id} value={version.id}>{comparisonVersionLabel(version, t)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${fieldId}-target`} className="text-sm font-medium">{t.target}</label>
            <select id={`${fieldId}-target`} className={fieldClass} value={targetId} disabled={comparing}
              onChange={(event) => { setDraft({ baseId, targetId: event.target.value }); setResult(null); }}>
              {versions.map((version) => <option key={version.id} value={version.id}>{comparisonVersionLabel(version, t)}</option>)}
            </select>
          </div>
          <button type="submit" disabled={comparing || baseId === targetId}
            className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
            {comparing ? t.comparing : t.compare}
          </button>
        </form>
      )}
      {!loading && error && (
        <button type="button" onClick={() => setReload((count) => count + 1)} className={buttonClass}>{t.reload}</button>
      )}
      {result && available && <>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-base font-semibold">{t.compareLabel(result.base.number, result.target.number)}</h3>
          <VersionComparisonExportButtons report={{ ...result, projectName, filters }} hasChanges={filtered.length > 0}
            className={cn(buttonClass, 'inline-flex items-center gap-1.5')} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {changeKinds.map((value) => (
            <div key={value} className={cn('rounded-lg px-3 py-2 sm:px-4', kindColor[value])}>
              <p className="text-lg font-semibold tabular-nums">{changes.filter((change) => change.kind === value).length}</p>
              <p className="text-xs font-medium">{t.kinds[value]}</p>
            </div>
          ))}
        </div>
        {warnings.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        )}
        {available.review.length > 0 && (
          <details open className="rounded-lg border border-amber-200 bg-white p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{t.review(available.review.length)}</summary>
            <p className="mt-2 text-xs text-[#6b6460]">{t.reviewDescription}</p>
            <ul className="mt-2 max-h-56 space-y-2 overflow-auto">
              {available.review.map((risk) => <li key={risk.id}>
                <strong>{risk.label}</strong> · {risk.location}
                <p className="text-xs text-[#6b6460]">{risk.reasons.map((reason) => t.reasons[reason]).join(' · ')}</p>
                {risk.target && workingVersion && (
                  <Link href={riskAssessmentHref(risk.target, workingVersion.id)}
                    className="text-xs font-medium text-indigo-700 hover:underline">
                    {t.openRiskAssessment(workingVersion.number)}
                  </Link>
                )}
              </li>)}
            </ul>
          </details>
        )}
        {changes.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(12rem,2fr)_1fr_1fr]">
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor={`${fieldId}-search`} className="text-sm font-medium">{t.search}</label>
            <input id={`${fieldId}-search`} type="search" className={fieldClass} value={query} placeholder={t.searchPlaceholder}
              onChange={(event) => updateFilters({ ...filters, query: event.target.value })} />
          </div>
          <div className="min-w-0">
            <label htmlFor={`${fieldId}-category`} className="text-sm font-medium">{t.category}</label>
            <select id={`${fieldId}-category`} className={fieldClass} value={category}
              onChange={(event) => updateFilters({ ...filters, category: changeCategories.find((value) => value === event.target.value) ?? '' })}>
              <option value="">{t.all}</option>
              {changeCategories.map((value) => <option key={value} value={value}>{t.categories[value]}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor={`${fieldId}-kind`} className="text-sm font-medium">{t.change}</label>
            <select id={`${fieldId}-kind`} className={fieldClass} value={kind}
              onChange={(event) => updateFilters({ ...filters, kind: changeKinds.find((value) => value === event.target.value) ?? '' })}>
              <option value="">{t.all}</option>
              {changeKinds.map((value) => <option key={value} value={value}>{t.kinds[value]}</option>)}
            </select>
          </div>
        </div>}
        {hasFilters && changes.length > 0 && (
          <div className="flex items-center justify-between gap-2 text-sm text-[#6b6460]">
            <p role="status">{t.matchCount(filtered.length, changes.length)}</p>
            <button type="button" className="font-medium text-indigo-700 hover:underline" onClick={() => updateFilters(emptyFilters)}>
              {t.resetFilters}
            </button>
          </div>
        )}
        <div className="overflow-hidden rounded-lg border border-[#e5e1d8] bg-white">
          {shown.map((change) => (
            <ChangeRow key={`${change.category}:${change.id}`} change={change} t={t} verification={verification}
              dashboardDiagramId={dashboardDiagramId} base={result.base} target={result.target} />
          ))}
          {shown.length === 0 && <p className="p-4 text-sm text-[#6b6460]">{changes.length ? t.noMatches : t.noChanges}</p>}
        </div>
        {filtered.length > pageSize && <nav className="flex items-center justify-between gap-2 text-sm">
          <button type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} className={buttonClass}>{t.previous}</button>
          <span>{t.page(start + 1, start + shown.length, filtered.length)}</span>
          <button type="button" disabled={start + shown.length >= filtered.length} onClick={() => setPage((value) => value + 1)} className={buttonClass}>{t.next}</button>
        </nav>}
      </>}
    </section>
  );
}
