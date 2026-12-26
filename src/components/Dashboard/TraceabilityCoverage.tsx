import { useId } from 'react';
import { useTraceabilityGapsT } from '@/i18n/traceabilityGaps';
import { traceabilityMetrics, type TraceabilityCoverage } from '@/utils/traceabilityGaps';

export function TraceabilityCoverageSummary({ coverage }: { coverage: TraceabilityCoverage }) {
  const t = useTraceabilityGapsT().coverage;
  const heading = useId();

  return (
    <section aria-labelledby={heading} className="mt-4 border-y border-[#eeeae4] py-3">
      <h4 id={heading} className="text-sm font-semibold">{t.title}</h4>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {traceabilityMetrics.map((metric) => {
          const { covered, total } = coverage[metric];
          const percent = total > 0 ? Math.floor(100 * covered / total) : null;
          return (
            <div key={metric} className="flex min-w-0 flex-col gap-1 rounded-md bg-[#f7f5f0] p-2 text-xs">
              <dt className="break-words font-medium">{t.metrics[metric]}</dt>
              <dd className="mt-auto">
                <div className="flex flex-wrap justify-between gap-x-1 tabular-nums">
                  <span>{t.count(covered, total)}</span>
                  {percent !== null && <span className="font-semibold">{t.percent(percent)}</span>}
                </div>
                <div aria-hidden="true" className="mt-1 h-1 overflow-hidden rounded-full bg-[#e5e1d8]">
                  <div className="h-full bg-indigo-600" style={{ width: `${percent ?? 0}%` }} />
                </div>
              </dd>
            </div>
          );
        })}
      </dl>
      <details className="mt-3 text-xs text-[#6b6460]">
        <summary className="cursor-pointer font-medium text-[#1a1917]">{t.methodology}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>{t.treatment}</li>
          <li>{t.evidence}</li>
          <li>{t.chain}</li>
          <li>{t.percentages}</li>
        </ul>
      </details>
    </section>
  );
}
