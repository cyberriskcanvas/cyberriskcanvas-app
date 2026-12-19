'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getProjectVersions } from '@/actions/baselines';
import { compareProjectVersions } from '@/actions/versionComparison';
import { useVersionComparisonT, type VersionComparisonT } from '@/i18n/versionComparison';
import { useVerificationT } from '@/i18n/verification';
import { measureWorklistHref } from '@/utils/measurePlanning';
import type { VerificationStatus } from '@/utils/measureVerification';
import type { SecurityTestStatus } from '@/types';
import { changeCategories, changeKinds, type ChangeCategory, type ChangeKind, type VersionChange } from '@/utils/projectVersionDiff';
import { cn } from '@/utils/cn';

type Version = Awaited<ReturnType<typeof getProjectVersions>>[number];
type Result = Extract<Awaited<ReturnType<typeof compareProjectVersions>>, { status: 'ok' }>;
const pageSize = 25;
const fieldClass = 'mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';
const buttonClass = 'rounded-md border border-[#ded9cf] bg-white px-3 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const kindColor: Record<ChangeKind, string> = {
  added: 'bg-green-100 text-green-800', removed: 'bg-red-100 text-red-800', modified: 'bg-amber-100 text-amber-800',
};

function displayValue(value: string, t: VersionComparisonT): string {
  if (value === 'true') return t.yes;
  if (value === 'false') return t.no;
  return value || '—';
}

function ChangeRow({ change, t, verification, dashboardDiagramId, base, target }: {
  change: VersionChange; t: VersionComparisonT; verification: ReturnType<typeof useVerificationT>;
  dashboardDiagramId: string; base: Result['base']; target: Result['target'];
}) {
  const { measure } = change;

  function displayField(name: string, value: string) {
    if (name === 'verification') return verification.statuses[value as VerificationStatus] ?? displayValue(value, t);
    if (change.category === 'tests' && name === 'status' && Object.hasOwn(verification.testStatuses, value)) {
      return verification.testStatuses[value as SecurityTestStatus];
    }
    return displayValue(value, t);
  }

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
        {change.fields.map((field) => (
          <div key={field.name} className="min-w-0">
            <dt className="font-semibold">
              {change.category === 'tests' && field.name === 'status' ? verification.details.result
                : t.fields[field.name as keyof typeof t.fields] ?? field.name}
            </dt>
            <dd className="mt-0.5 break-words">
              {change.kind !== 'added' && displayField(field.name, field.before)}
              {change.kind === 'modified' && <span className="px-1 text-[#6b6460]">→</span>}
              {change.kind !== 'removed' && displayField(field.name, field.after)}
            </dd>
          </div>
        ))}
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

export function VersionComparisonPanel({ projectId, dashboardDiagramId }: { projectId: string; dashboardDiagramId: string }) {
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
  const [category, setCategory] = useState<ChangeCategory | ''>('');
  const [kind, setKind] = useState<ChangeKind | ''>('');
  const [page, setPage] = useState(0);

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
      if (selected.status === 'ok') setResult(selected);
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
    window.history.replaceState(null, '', `?${params}`);
  }

  const available = result?.comparison;
  const missingCiVersions = result ? [
    result.comparison.missingCi.base ? `v${result.base.number}` : '',
    result.comparison.missingCi.target ? `v${result.target.number}` : '',
  ].filter(Boolean) : [];
  const changes = available?.changes ?? [];
  const filtered = changes.filter((change) => (!category || change.category === category) && (!kind || change.kind === kind));
  const start = page * pageSize;
  const shown = filtered.slice(start, start + pageSize);
  const option = (version: Version) => `v${version.number}${version.label ? ` · ${version.label}` : ''} · ${version.status === 'active' ? t.active : t.frozen}`;
  const parts = (values: string[]) => values.map((value) => value || t.defaultPart).join(', ');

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
              {versions.map((version) => <option key={version.id} value={version.id}>{option(version)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${fieldId}-target`} className="text-sm font-medium">{t.target}</label>
            <select id={`${fieldId}-target`} className={fieldClass} value={targetId} disabled={comparing}
              onChange={(event) => { setDraft({ baseId, targetId: event.target.value }); setResult(null); }}>
              {versions.map((version) => <option key={version.id} value={version.id}>{option(version)}</option>)}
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
        <h3 className="text-base font-semibold">{t.compareLabel(result.base.number, result.target.number)}</h3>
        <div className="grid grid-cols-3 gap-2">
          {changeKinds.map((value) => (
            <div key={value} className={cn('rounded-lg px-3 py-2 sm:px-4', kindColor[value])}>
              <p className="text-lg font-semibold tabular-nums">{changes.filter((change) => change.kind === value).length}</p>
              <p className="text-xs font-medium">{t.kinds[value]}</p>
            </div>
          ))}
        </div>
        {(available.missingArchitecture || missingCiVersions.length > 0 || !available.sbomCompared ||
          available.sbomBaseOnly.length > 0 || available.sbomTargetOnly.length > 0) && (
          <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {available.missingArchitecture && <li>{t.missingArchitecture}</li>}
            {missingCiVersions.length > 0 && <li>{t.missingCi(missingCiVersions.join(', '))}</li>}
            {!available.sbomCompared && <li>{t.noSboms}</li>}
            {available.sbomBaseOnly.length > 0 && <li>{t.baseOnly} · {parts(available.sbomBaseOnly)}</li>}
            {available.sbomTargetOnly.length > 0 && <li>{t.targetOnly} · {parts(available.sbomTargetOnly)}</li>}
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
              </li>)}
            </ul>
          </details>
        )}
        {changes.length > 0 && <div className="grid grid-cols-2 gap-3 sm:max-w-lg">
          <div>
            <label htmlFor={`${fieldId}-category`} className="text-sm font-medium">{t.category}</label>
            <select id={`${fieldId}-category`} className={fieldClass} value={category} onChange={(event) => { setCategory(event.target.value as ChangeCategory | ''); setPage(0); }}>
              <option value="">{t.all}</option>
              {changeCategories.map((value) => <option key={value} value={value}>{t.categories[value]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${fieldId}-kind`} className="text-sm font-medium">{t.change}</label>
            <select id={`${fieldId}-kind`} className={fieldClass} value={kind} onChange={(event) => { setKind(event.target.value as ChangeKind | ''); setPage(0); }}>
              <option value="">{t.all}</option>
              {changeKinds.map((value) => <option key={value} value={value}>{t.kinds[value]}</option>)}
            </select>
          </div>
        </div>}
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
