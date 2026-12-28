'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getRiskEvidenceReport } from '@/actions/riskDecisionEvidence';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useResidualReviewT } from '@/i18n/residualRiskReview';
import { measureEvidenceDownloadHref } from '@/utils/measureEvidence';
import { riskAssessmentHref } from '@/utils/riskAssessment';

type Result = Awaited<ReturnType<typeof getRiskEvidenceReport>>;

export function RiskDecisionEvidencePanel({ projectId }: { projectId: string }) {
  const t = useRiskAssessmentT().decisionEvidence;
  const reviewT = useResidualReviewT();
  const [versionId, setVersionId] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed' | 'ready'>('idle');

  async function load(id: string) {
    setVersionId(id);
    setStatus('loading');
    try {
      setResult(await getRiskEvidenceReport(projectId, id || undefined));
      setStatus('ready');
    } catch {
      setStatus('failed');
    }
  }

  const report = status === 'ready' ? result?.report : null;
  const frozen = report?.version.status === 'frozen';
  const byId = new Map(report?.files.map((file) => [file.id, file.name]));

  return (
    <details className="rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] sm:p-5 xl:col-span-2"
      onToggle={(event) => {
        if (event.currentTarget.open && status === 'idle') void load('');
      }}>
      <summary className="cursor-pointer text-sm font-semibold">{t.title}</summary>
      {result && (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {t.version}
          <select value={versionId} onChange={(event) => load(event.target.value)} disabled={status === 'loading'}
            className="max-w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5">
            <option value="">{t.working}</option>
            {result.versions.filter(({ status }) => status === 'frozen').map(({ id, number, label }) => (
              <option key={id} value={id}>v{number}{label && ` · ${label}`}</option>
            ))}
          </select>
        </label>
      )}
      {status === 'loading' && <p role="status" className="mt-3 text-sm text-[#6b6460]">{t.loading}</p>}
      {status === 'failed' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-red-700">{t.failed}</p>
          <button type="button" className="text-indigo-700 hover:underline" onClick={() => load(versionId)}>{t.retry}</button>
        </div>
      )}
      {status === 'ready' && !report && <p className="mt-3 text-sm text-[#6b6460]">{t.versionUnavailable}</p>}
      {report && report.decisions.length === 0 && <p className="mt-3 text-sm text-[#6b6460]">{t.noDecisions}</p>}
      {report && report.decisions.length > 0 && (
        <ul className="mt-2 divide-y divide-[#eeeae4]">
          {report.decisions.map((decision) => (
            <li key={JSON.stringify([decision.diagramId, decision.componentId, decision.riskId])}
              className="grid gap-2 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <div className="min-w-0 break-words">
                {frozen ? <p className="font-medium">{decision.riskName}</p> : (
                  <Link href={riskAssessmentHref(decision, report.version.id)} className="font-medium text-indigo-700 hover:underline">
                    {decision.riskName}
                  </Link>
                )}
                <p className="text-xs text-[#6b6460]">{decision.diagramName} · {decision.componentLabel}</p>
              </div>
              <dl className="grid gap-2 text-xs sm:grid-cols-2">
                {(['residual', 'acceptance'] as const).filter((kind) => decision.evidence[kind].length > 0).map((kind) => (
                  <div key={kind} className="min-w-0 break-words">
                    <dt className="font-medium">{t[kind]}</dt>
                    <dd className="mt-1">
                      {kind === 'residual' && decision.residual && (
                        <p className="mb-1 text-[#6b6460]">
                          {[
                            `${decision.residual.likelihood} × ${decision.residual.impact} = ${decision.residual.likelihood * decision.residual.impact}`,
                            decision.residual.assessedBy, decision.residual.assessedAt?.slice(0, 10),
                          ].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {kind === 'acceptance' && decision.acceptance && (
                        <p className="mb-1 text-[#6b6460]">
                          {[decision.acceptance.actor, decision.acceptance.date?.slice(0, 10), decision.acceptance.reason].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <ul className="space-y-0.5">
                        {decision.evidence[kind].map((id) => {
                          const name = byId.get(id);
                          return (
                            <li key={id}>
                              {name === undefined ? <span className="text-amber-800">{t.unavailable}</span> : (
                                <a className="text-indigo-700 hover:underline"
                                  href={measureEvidenceDownloadHref(projectId, id, frozen ? report.version.id : undefined)}>
                                  {name}
                                </a>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
      {report && report.reviews.length > 0 && (
        <section className="mt-4 border-t border-[#eeeae4] pt-3">
          <h3 className="text-sm font-semibold">{reviewT.report}</h3>
          <ul className="mt-2 divide-y divide-[#eeeae4]">
            {report.reviews.map((review) => <li key={review.entry.id} className="py-2 text-sm">
              <p className="break-words font-medium">
                {frozen ? review.riskName : <Link className="text-indigo-700 hover:underline"
                  href={riskAssessmentHref(review, report.version.id)}>{review.riskName}</Link>}
                {' · '}{reviewT.statuses[review.status]}
              </p>
              <p className="text-xs text-[#6b6460]">{review.diagramName} · {review.componentLabel}</p>
              <p className="mt-1 text-xs">{reviewT.requestedBy} {review.entry.requesterName} · {review.entry.requestedAt.slice(0, 10)}</p>
              {review.entry.reviewerName && <p className="text-xs">
                {reviewT.reviewedBy} {review.entry.reviewerName} · {review.entry.decidedAt?.slice(0, 10)}
              </p>}
              {review.entry.note && <p className="whitespace-pre-wrap break-words text-xs">{review.entry.note}</p>}
            </li>)}
          </ul>
        </section>
      )}
    </details>
  );
}
