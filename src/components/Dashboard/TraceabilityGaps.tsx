'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useTraceabilityGapsT } from '@/i18n/traceabilityGaps';
import { useVerificationT } from '@/i18n/verification';
import { measureWorklistHref } from '@/utils/measurePlanning';
import { requirementCode } from '@/utils/productSecurityRequirements';
import { riskAssessmentHref } from '@/utils/riskAssessment';
import { traceabilityGapKinds, type TraceabilityGap, type TraceabilityGapKind } from '@/utils/traceabilityGaps';

function entryHref(gap: TraceabilityGap, diagramId: string, versionId: string | null) {
  if (!gap.component) return null;
  const componentId = gap.component.id;
  switch (gap.kind) {
    case 'high-risk-without-measure':
    case 'risk-without-test':
      if (versionId) return riskAssessmentHref({ diagramId, componentId, riskId: gap.id }, versionId);
      break;
    case 'measure-without-evidence':
    case 'implemented-without-verification':
      return measureWorklistHref({ diagramId, componentId, measureId: gap.id });
  }
  const query = new URLSearchParams({ component: componentId });
  return `/diagram/${encodeURIComponent(diagramId)}?${query}`;
}

export function TraceabilityGaps({ gaps, diagramId, versionId }: {
  gaps: TraceabilityGap[];
  diagramId: string;
  versionId: string | null;
}) {
  const t = useTraceabilityGapsT();
  const verification = useVerificationT();
  const heading = useId();
  const [filter, setFilter] = useState<TraceabilityGapKind | ''>('');
  const counts = new Map<TraceabilityGapKind, number>();
  for (const gap of gaps) counts.set(gap.kind, (counts.get(gap.kind) ?? 0) + 1);
  const visible = filter ? gaps.filter((gap) => gap.kind === filter) : gaps;

  return (
    <section aria-labelledby={heading} className="rounded-xl border border-[#e5e1d8] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={heading} className="text-sm font-semibold text-[#1a1917]">{t.title}</h3>
          <p className="mt-1 text-xs text-[#6b6460]">{t.scope}</p>
        </div>
        {gaps.length > 0 && (
          <select aria-label={t.filter} value={filter}
            className="max-w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm"
            onChange={(event) => setFilter(traceabilityGapKinds.find((kind) => kind === event.target.value) ?? '')}>
            <option value="">{t.all} ({gaps.length})</option>
            {traceabilityGapKinds.filter((kind) => counts.has(kind) || filter === kind).map((kind) => (
              <option key={kind} value={kind}>{t.kinds[kind]} ({counts.get(kind) ?? 0})</option>
            ))}
          </select>
        )}
      </div>
      {visible.length > 0 ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#e5e1d8] text-[#6b6460]">
              <tr>
                {[t.kind, t.entry, t.component, t.details].map((label) => <th key={label} scope="col" className="px-2 py-2">{label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {visible.map((gap) => {
                const href = entryHref(gap, diagramId, versionId);
                const relatedRequirements = (gap.requirements ?? []).map((requirement) => (
                  `${requirementCode(requirement.number)} · ${requirement.title}`
                ));
                return (
                  <tr key={JSON.stringify([gap.kind, gap.component?.id, gap.id])}>
                    <td className="px-2 py-2.5">{t.kinds[gap.kind]}</td>
                    <th scope="row" className="px-2 py-2.5 font-medium">
                      {href ? <Link href={href} className="text-indigo-700 hover:underline">{gap.label}</Link> : gap.label}
                    </th>
                    <td className="px-2 py-2.5">{gap.component?.label ?? '—'}</td>
                    <td className="px-2 py-2.5 text-[#6b6460]">
                      {[gap.verification && verification.statuses[gap.verification], ...relatedRequirements].filter(Boolean).join(' · ') || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="mt-4 text-sm text-[#6b6460]">{t.empty}</p>}
      {gaps.length > 0 && <p role="status" className="mt-3 text-xs text-[#6b6460]">{t.count(visible.length, gaps.length)}</p>}
    </section>
  );
}
