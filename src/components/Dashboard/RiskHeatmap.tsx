import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useRiskHeatmapT } from '@/i18n/riskHeatmap';
import type { FlatRisk } from '@/utils/aggregateDiagram';
import { cn } from '@/utils/cn';
import { calcRiskLevel, riskAssessmentHref, riskRatings } from '@/utils/riskAssessment';
import { assessmentRowKey } from '@/utils/riskAssessmentTable';
import { riskHeatmapCell, riskHeatmapGroups, riskHeatmapStages, type RiskHeatmapStage } from '@/utils/riskHeatmap';
import { riskAcceptanceState } from '@/utils/riskPlanning';

const CELL_BG = {
  critical: 'bg-red-100 enabled:hover:bg-red-200',
  high: 'bg-orange-100 enabled:hover:bg-orange-200',
  medium: 'bg-yellow-100 enabled:hover:bg-yellow-200',
  low: 'bg-green-100 enabled:hover:bg-green-200',
  negligible: 'bg-gray-100 enabled:hover:bg-gray-200',
};

const legend = ['critical', 'high', 'medium', 'low', 'negligible'] as const;
const impactRows = [...riskRatings].reverse();

export function RiskHeatmap({ risks, diagramId, versionId }: {
  risks: readonly FlatRisk[];
  diagramId: string;
  versionId: string | null;
}) {
  const t = useRiskHeatmapT();
  const assessment = useRiskAssessmentT();
  const id = useId();
  const [selected, setSelected] = useState<{ stage: RiskHeatmapStage; likelihood: number; impact: number } | null>(null);
  const matrices = useMemo(() => riskHeatmapStages.map((stage) => ({ stage, ...riskHeatmapGroups(risks, stage) })), [risks]);
  const titles = { original: assessment.original, target: assessment.targetRisk, residual: assessment.residual };

  return <section aria-labelledby={id} className="space-y-3 rounded-xl border border-[#e5e1d8] bg-white p-3 sm:p-5">
    <h3 id={id} className="text-sm font-semibold text-[#1a1917]">{t.title}</h3>
    <ul aria-label={t.legend} className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5b554f]">
      {legend.map((level) => <li key={level} className="inline-flex items-center gap-1">
        <span aria-hidden="true" className={cn('h-3 w-3 rounded border border-black/10', CELL_BG[level])} />
        {assessment.levels[level]}
      </li>)}
    </ul>
    <div className="grid items-start gap-3 lg:grid-cols-3">
      {matrices.map(({ stage, cells, rated, missing }) => {
        const heading = `${id}-${stage}`;
        const details = selected?.stage === stage ? selected : null;
        const matching = details ? cells.get(riskHeatmapCell(details.likelihood, details.impact)) ?? [] : [];
        return <article key={stage} className="min-w-0 space-y-2 rounded-lg border border-[#eeeae4] p-2.5" aria-labelledby={heading}>
          <div>
            <h4 id={heading} className="text-sm font-semibold">{titles[stage]}</h4>
            <p className="text-xs text-[#6b6460]">
              {t.coverage(rated, risks.length)}{missing > 0 && ` · ${t.missing(missing)}`}
            </p>
          </div>
          <table aria-labelledby={heading} className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs tabular-nums">
            <caption className="pb-1 text-left text-xs text-[#6b6460]">{t.axes(assessment.impact, assessment.likelihood)}</caption>
            <thead className="text-[#6b6460]">
              <tr><td className="w-5" />{riskRatings.map((value) => <th key={value} scope="col">{value}</th>)}</tr>
            </thead>
            <tbody>
              {impactRows.map((impact) => <tr key={impact}>
                <th scope="row" className="text-[#6b6460]">{impact}</th>
                {riskRatings.map((likelihood) => {
                  const level = calcRiskLevel(likelihood, impact);
                  const count = cells.get(riskHeatmapCell(likelihood, impact))?.length ?? 0;
                  const active = details?.likelihood === likelihood && details.impact === impact;
                  const label = t.cell(likelihood, impact, assessment.levels[level], count);
                  return <td key={likelihood}>
                    <button type="button" aria-label={label} aria-pressed={active} title={label} disabled={count === 0}
                      onClick={() => setSelected(active ? null : { stage, likelihood, impact })}
                      className={cn('h-10 w-full rounded text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-700',
                        count ? 'font-semibold text-[#1a1917]' : 'text-[#6b6460]', CELL_BG[level], active && 'ring-2 ring-inset ring-[#1e293b]')}>
                      {count || '–'}
                    </button>
                  </td>;
                })}
              </tr>)}
            </tbody>
          </table>
          {details && <div className="rounded border border-[#eeeae4] bg-[#faf9f7] px-2.5 py-2 text-xs">
            <p className="font-semibold">{details.likelihood} × {details.impact} · {assessment.levels[calcRiskLevel(details.likelihood, details.impact)]}</p>
            {matching.length === 0 ? <p className="mt-1 text-[#6b6460]">{t.noRisks}</p> : (
              <ul className="mt-1 max-h-56 divide-y divide-[#eeeae4] overflow-auto">
                {matching.map((risk) => {
                  const acceptance = riskAcceptanceState(risk);
                  const label = [risk.componentLabel, risk.threatName].filter(Boolean).join(' · ') || risk.id;
                  const status = acceptance === 'expired' ? assessment.status['acceptance-expired']
                    : acceptance === 'accepted' && risk.status !== 'mitigated'
                      ? (risk.acceptedByProfile ? t.acceptedByProfile : assessment.status['risk-accepted'])
                      : assessment.status[risk.status];
                  return <li key={assessmentRowKey(risk)} className="space-y-0.5 break-words py-1.5">
                    {versionId ? <Link className="font-medium text-indigo-700 hover:underline"
                      href={riskAssessmentHref({ diagramId, componentId: risk.componentId, riskId: risk.id }, versionId)}>{label}</Link>
                      : <p className="font-medium">{label}</p>}
                    <p className="text-[#6b6460]">{status}</p>
                  </li>;
                })}
              </ul>
            )}
          </div>}
        </article>;
      })}
    </div>
  </section>;
}
