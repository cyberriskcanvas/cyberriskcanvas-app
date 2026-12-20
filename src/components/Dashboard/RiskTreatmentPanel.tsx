'use client';

import Link from 'next/link';
import type { FlatRisk } from '@/utils/aggregateDiagram';
import { riskAssessmentHref } from '@/utils/riskAssessment';
import { riskTreatmentLinkLabel } from '@/utils/riskTreatment';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { cn } from '@/utils/cn';

export function RiskTreatmentPanel({ risks, diagramId, versionId }: {
  risks: FlatRisk[];
  diagramId: string;
  versionId: string | null;
}) {
  const t = useRiskAssessmentT();
  const linked = risks.filter(({ treatment }) => treatment.assets.length || treatment.measures.length);
  if (!linked.length) return null;

  return (
    <section className="rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] sm:p-5 xl:col-span-2">
      <h3 className="text-sm font-semibold text-[#1a1917]">{t.treatment.links}</h3>
      <ul className="mt-2 divide-y divide-[#eeeae4]">
        {linked.map(({ id, componentId, componentLabel, threatName, treatment }) => (
          <li key={JSON.stringify([componentId, id])} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="min-w-0 break-words text-sm">
              {versionId ? (
                <Link className="font-medium text-indigo-700 hover:underline"
                  href={riskAssessmentHref({ diagramId, componentId, riskId: id }, versionId)}>
                  {threatName ?? id}
                </Link>
              ) : <p className="font-medium">{threatName ?? id}</p>}
              <p className="text-xs text-[#6b6460]">{componentLabel}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              {(['assets', 'measures'] as const).map((kind) => (
                <div key={kind} className="min-w-0 break-words">
                  <dt className="font-medium">{t.views[kind]}</dt>
                  <dd className="mt-1 text-[#6b6460]">
                    {treatment[kind].length > 0 ? (
                      <ul className="space-y-0.5">
                        {treatment[kind].map((link) => (
                          <li key={link.id} className={cn(link.label === undefined && 'text-amber-800')}>
                            {riskTreatmentLinkLabel(link, t.treatment.missingAsset)}
                          </li>
                        ))}
                      </ul>
                    ) : '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
