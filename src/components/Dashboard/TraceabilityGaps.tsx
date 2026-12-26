'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { getProductTraceabilityReport } from '@/actions/traceability';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { useTraceabilityGapsT } from '@/i18n/traceabilityGaps';
import { useVerificationT } from '@/i18n/verification';
import { measureWorklistHref } from '@/utils/measurePlanning';
import { requirementCode } from '@/utils/productSecurityRequirements';
import { riskAssessmentHref } from '@/utils/riskAssessment';
import { cn } from '@/utils/cn';
import { traceabilityGapKinds, type TraceabilityGap, type TraceabilityGapKind, type TraceabilityReport } from '@/utils/traceabilityGaps';
import { TraceabilityCoverageSummary } from './TraceabilityCoverage';

function entryHref(gap: TraceabilityGap, diagramId: string, versionId: string | null) {
  if (!gap.component) return null;
  const sourceDiagramId = gap.diagram?.id ?? diagramId;
  const componentId = gap.component.id;
  switch (gap.kind) {
    case 'high-risk-without-measure':
    case 'risk-without-test':
      if (versionId) return riskAssessmentHref({ diagramId: sourceDiagramId, componentId, riskId: gap.id }, versionId);
      break;
    case 'measure-without-evidence':
    case 'implemented-without-verification':
      return measureWorklistHref({ diagramId: sourceDiagramId, componentId, measureId: gap.id });
  }
  const query = new URLSearchParams({ component: componentId });
  return `/diagram/${encodeURIComponent(sourceDiagramId)}?${query}`;
}

const fieldClass = 'max-w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';
const buttonClass = 'rounded-md border border-[#ded9cf] px-2 py-1 font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const productPageSize = 25;
type ProductReport = Awaited<ReturnType<typeof getProductTraceabilityReport>> | { status: 'loading' | 'failed' };

export function TraceabilityGaps({ report, projectId, diagramId, versionId }: {
  report: TraceabilityReport;
  projectId: string;
  diagramId: string;
  versionId: string | null;
}) {
  const t = useTraceabilityGapsT();
  const verification = useVerificationT();
  const heading = useId();
  const [filter, setFilter] = useState<TraceabilityGapKind | ''>('');
  const [scope, setScope] = useState<'diagram' | 'product'>('diagram');
  const [product, setProduct] = useState<ProductReport>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (scope === 'diagram') return;
    let active = true;
    getProductTraceabilityReport(projectId).then((result) => {
      if (active) setProduct(result);
    }).catch(() => {
      if (active) setProduct({ status: 'failed' });
    });
    return () => { active = false; };
  }, [scope, projectId, attempt]);

  const productScope = scope === 'product';
  const activeReport = productScope ? product.status === 'ok' ? product : null : report;
  const allGaps = activeReport?.gaps ?? [];
  const linkVersion = productScope && product.status === 'ok' ? product.versionId : versionId;
  const gapLabel = (kind: TraceabilityGapKind) =>
    productScope && kind === 'requirement-without-measure' ? t.productRequirementGap : t.kinds[kind];
  const counts = new Map<TraceabilityGapKind, number>();
  for (const gap of allGaps) counts.set(gap.kind, (counts.get(gap.kind) ?? 0) + 1);
  const matching = filter ? allGaps.filter((gap) => gap.kind === filter) : allGaps;
  const start = page * productPageSize;
  const visible = productScope ? matching.slice(start, start + productPageSize) : matching;
  const desktopColumn = productScope && 'hidden sm:table-cell';

  return (
    <section aria-labelledby={heading} className="rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={heading} className="text-sm font-semibold text-[#1a1917]">{t.title}</h3>
          {!productScope && <p className="mt-1 text-xs text-[#6b6460]">{t.scope}</p>}
          {productScope && product.status === 'ok' && <p className="mt-1 text-xs text-[#6b6460]">{t.productScope(product.diagramCount)}</p>}
        </div>
        <select aria-label={t.scopeLabel} value={scope} className={fieldClass} onChange={(event) => {
          const next = event.target.value === 'product' ? 'product' : 'diagram';
          setScope(next);
          setPage(0);
          if (next === 'product') setProduct({ status: 'loading' });
        }}>
          <option value="diagram">{t.diagram}</option>
          <option value="product">{t.product}</option>
        </select>
      </div>
      {productScope && product.status === 'loading' && <p role="status" className="mt-4 text-sm text-[#6b6460]">{t.loading}</p>}
      {productScope && (product.status === 'failed' || product.status === 'changed') && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-red-700">{t[product.status]}</p>
          <button type="button" className={buttonClass} onClick={() => {
            setProduct({ status: 'loading' });
            setPage(0);
            setAttempt((pre) => pre + 1);
          }}>{t.retry}</button>
        </div>
      )}
      {activeReport && <TraceabilityCoverageSummary coverage={activeReport.coverage} />}
      {allGaps.length > 0 && (
        <select aria-label={t.filter} value={filter} className={cn('mt-3', fieldClass)}
          onChange={(event) => {
            setFilter(traceabilityGapKinds.find((kind) => kind === event.target.value) ?? '');
            setPage(0);
          }}>
          <option value="">{t.all} ({allGaps.length})</option>
          {traceabilityGapKinds.filter((kind) => counts.has(kind) || filter === kind).map((kind) => (
            <option key={kind} value={kind}>{gapLabel(kind)} ({counts.get(kind) ?? 0})</option>
          ))}
        </select>
      )}
      {visible.length > 0 ? (
        <div className="mt-4 overflow-x-auto">
          <table className={cn('w-full text-left text-xs', productScope && 'table-fixed sm:table-auto')}>
            <thead className="border-b border-[#e5e1d8] text-[#6b6460]">
              <tr>
                <th scope="col" className={cn('px-2 py-2', desktopColumn)}>{t.kind}</th>
                <th scope="col" className={cn('px-2 py-2', productScope && 'w-3/5 sm:w-auto')}>{t.entry}</th>
                <th scope="col" className="px-2 py-2">{productScope ? t.location : t.component}</th>
                <th scope="col" className={cn('px-2 py-2', desktopColumn)}>{t.details}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {visible.map((gap) => {
                const href = entryHref(gap, diagramId, linkVersion);
                const relatedRequirements = (gap.requirements ?? []).map((requirement) => (
                  `${requirementCode(requirement.number)} · ${requirement.title}`
                ));
                const details = [gap.verification && verification.statuses[gap.verification], ...relatedRequirements].filter(Boolean).join(' · ');
                return (
                  <tr key={JSON.stringify([gap.kind, gap.diagram?.id, gap.component?.id, gap.id])}>
                    <td className={cn('px-2 py-2.5', desktopColumn)}>{gapLabel(gap.kind)}</td>
                    <th scope="row" className="break-words px-2 py-2.5 font-medium">
                      {href ? <Link href={href} className="text-indigo-700 hover:underline">{gap.label}</Link> : <span>{gap.label}</span>}
                      {productScope && (
                        <div className="mt-1 space-y-0.5 font-normal text-[#6b6460] sm:hidden">
                          <p>{gapLabel(gap.kind)}</p>
                          {details && <p>{details}</p>}
                        </div>
                      )}
                    </th>
                    <td className="break-words px-2 py-2.5">
                      {productScope && <span className="block font-medium">{gap.diagram?.label ?? t.product}</span>}
                      {gap.component?.label ?? (!productScope && '—')}
                    </td>
                    <td className={cn('px-2 py-2.5 text-[#6b6460]', desktopColumn)}>{details || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : activeReport && (
        <p className="mt-4 text-sm text-[#6b6460]">{allGaps.length > 0 ? t.emptyFilter : t.empty}</p>
      )}
      {allGaps.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b6460]">
          <p role="status">{t.count(matching.length, allGaps.length)}</p>
          {productScope && (
            <PaginationBar
              page={page + 1}
              totalPages={Math.ceil(matching.length / productPageSize)}
              previousLabel={t.previous}
              nextLabel={t.next}
              pageLabel={t.page(start + 1, start + visible.length, matching.length)}
              onChange={(nextPage) => setPage(nextPage - 1)}
              className="flex flex-wrap items-center gap-2"
              buttonClassName={buttonClass}
            />
          )}
        </div>
      )}
    </section>
  );
}
