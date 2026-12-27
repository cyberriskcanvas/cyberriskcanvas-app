'use client';

import { useEffect, useState } from 'react';
import { decideRiskAiReview, generateRiskAiReview, listRiskAiReviews } from '@/actions/riskAiReviews';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { AiReviewDecisionForm } from '@/components/AI/AiReviewDecisionForm';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { useRiskAiReviewT } from '@/i18n/riskAiReview';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';

type Data = Extract<Awaited<ReturnType<typeof listRiskAiReviews>>, { status: 'ready' }>;
type Review = Data['reviews'][number];
type Feedback = Exclude<Awaited<ReturnType<typeof generateRiskAiReview>>, 'saved'>;
type Target = Parameters<typeof listRiskAiReviews>[0];
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';

function ReviewContent({ review }: { review: Review }) {
  const t = useRiskAiReviewT();
  const riskT = useRiskAssessmentT();
  const { t: measureT } = useMeasurePlanningT();
  const { t: reviewT } = useRequirementAiReviewT();
  const { assessments, component, measures, threat, evidence } = review.facts;
  const ratings = [
    { ...assessments.initial, label: riskT.original },
    { ...assessments.target, label: riskT.targetRisk },
    { ...assessments.residual, label: riskT.residual },
  ];
  const labels = new Map([
    ...ratings.map(({ ref, label }) => [ref, label] as const),
    ['T', [t.threat, threat.name].filter(Boolean).join(' · ')],
    ['E', t.evidence],
    ...measures.map(({ ref, title }) => [ref, `${t.measure} · ${title}`] as const),
  ]);
  return <>
    {review.points.length ? <ul className="space-y-2">
      {review.points.map((point, index) => <li key={index} className="space-y-1 break-words rounded border border-[#e5e1d8] bg-white p-2 text-sm">
        <p className="text-xs font-medium text-[#6b6460]">{t.areas[point.area]}</p>
        <p className="whitespace-pre-wrap">{point.observation}</p>
        <p className="whitespace-pre-wrap"><strong>{reviewT.nextStep} </strong>{point.nextStep}</p>
        <p className="text-xs text-[#6b6460]">{point.sources.map((ref) => `${ref} · ${labels.get(ref)}`).join(' / ')}</p>
      </li>)}
    </ul> : <p className="text-sm">{reviewT.noPoints}</p>}
    <details className="break-words text-xs">
      <summary className="cursor-pointer font-medium">{reviewT.snapshot}</summary>
      <dl className="space-y-2 py-2">
        <div><dt className="font-medium">T · {labels.get('T')}</dt><dd>{component}</dd>
          {threat.description && <dd className="whitespace-pre-wrap">{threat.description}</dd>}
        </div>
        {ratings.map(({ ref, label, rating }) => <div key={ref}><dt className="font-medium">{ref} · {label}</dt>
          <dd>{rating ? `L${rating.likelihood} × I${rating.impact} · ${riskT.levels[rating.level]}` : t.noRating}</dd>
          {rating?.rationale && <dd className="whitespace-pre-wrap">{rating.rationale}</dd>}
        </div>)}
        {measures.map(({ ref, title, status, description }) => <div key={ref}><dt className="font-medium">{ref} · {title}</dt>
          <dd>{measureT.statuses[status]}</dd>
          {description && <dd className="whitespace-pre-wrap">{description}</dd>}
        </div>)}
        <div><dt className="font-medium">E · {t.evidence}</dt>
          <dd>{t.residualEvidence} · {t.available(evidence.residual.available, evidence.residual.linked)}</dd>
          {evidence.hasAcceptance && <dd>{t.acceptanceEvidence} · {t.available(evidence.acceptance.available, evidence.acceptance.linked)}</dd>}
        </div>
      </dl>
    </details>
  </>;
}

export function RiskAiReview({ target }: { target: Target }) {
  const t = useRiskAiReviewT();
  const { t: reviewT, lang } = useRequirementAiReviewT();
  const config = useAiAvailability();
  const [data, setData] = useState<Data | null>();
  const [feedback, setFeedback] = useState<Feedback>();
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState<'generating' | 'deciding'>();
  const { diagramId, versionId, componentId, riskId } = target;

  useEffect(() => {
    let active = true;
    listRiskAiReviews({ diagramId, versionId, componentId, riskId }).then((result) => {
      if (!active) return;
      setData(result.status === 'ready' ? result : null);
      if (result.status !== 'ready') setFeedback('stale');
    }).catch(() => { if (active) { setData(null); setFeedback('failed'); } });
    return () => { active = false; };
  }, [diagramId, versionId, componentId, riskId]);

  const review = data?.reviews.find((entry) => entry.id === selectedId) ?? data?.reviews[0];

  async function run(work: () => Promise<Feedback | 'saved'>, kind: NonNullable<typeof busy>) {
    setFeedback(undefined);
    setBusy(kind);
    try {
      const result = await work();
      if (result !== 'saved') setFeedback(result);
      if (result === 'saved' || result === 'stale') {
        const updated = await listRiskAiReviews(target);
        setData(updated.status === 'ready' ? updated : null);
        if (result === 'saved' && kind === 'generating') setSelectedId('');
      }
    } catch { setFeedback('failed'); }
    finally { setBusy(undefined); }
  }

  return <section className="space-y-2 pt-2">
    <AiModelInfo config={config} context={t.context} light />
    {config && <p className="text-xs text-[#6b6460]">{t.limits}</p>}
    <button type="button" className={button} disabled={!config || !data || !!busy}
      onClick={() => void run(() => generateRiskAiReview(target, lang), 'generating')}>
      {busy === 'generating' ? reviewT.generating : t.start}
    </button>
    {feedback && <p role="alert" className="text-sm text-amber-900">
      {feedback === 'stale' || feedback === 'tooLarge' ? t[feedback] : reviewT[feedback]}
    </p>}
    {data === undefined && <p role="status" className="text-sm">{reviewT.loading}</p>}
    {data && !review && <p className="text-sm text-[#6b6460]">{reviewT.noReviews}</p>}
    {review && <div className="space-y-2">
      <label className="block text-xs font-medium">{reviewT.history}
        <select aria-label={reviewT.history} value={review.id} disabled={!!busy} onChange={(event) => setSelectedId(event.target.value)}
          className="mt-1 block w-full rounded-md border border-[#ded9cf] bg-white p-2 text-sm">
          {data?.reviews.map((entry) => <option key={entry.id} value={entry.id}>
            {new Date(entry.createdAt).toLocaleString(lang)} · {entry.model} · {entry.decision === 'accepted' ? reviewT.accepted : entry.decision === 'dismissed' ? reviewT.dismissed : reviewT.pending}
          </option>)}
        </select>
      </label>
      {review.stale && feedback !== 'stale' && <p className="text-sm text-amber-900">{t.stale}</p>}
      <ReviewContent review={review} />
      {review.decision ? <div className="break-words rounded border border-[#e5e1d8] bg-white p-2 text-sm">
        <p className="font-medium">{review.decision === 'accepted' ? reviewT.accepted : reviewT.dismissed}</p>
        {review.reviewedAt && <p className="text-xs text-[#6b6460]">{review.reviewedBy} · {new Date(review.reviewedAt).toLocaleString(lang)}</p>}
        <p className="whitespace-pre-wrap">{review.decisionNote}</p>
      </div> : <AiReviewDecisionForm key={review.id} stale={review.stale} busy={!!busy}
        onDecide={(decision, note) => void run(() => decideRiskAiReview(target, review.id, decision, note), 'deciding')} />}
    </div>}
  </section>;
}
