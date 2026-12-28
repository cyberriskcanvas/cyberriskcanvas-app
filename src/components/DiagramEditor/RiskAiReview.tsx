'use client';

import { useEffect, useState } from 'react';
import { decideRiskAiReview, generateRiskAiReview, listRiskAiReviews } from '@/actions/riskAiReviews';
import { AiReviewPanel } from '@/components/AI/AiReviewPanel';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { useRiskAiReviewT } from '@/i18n/riskAiReview';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';

type Data = Extract<Awaited<ReturnType<typeof listRiskAiReviews>>, { status: 'ready' }>;
type Review = Data['reviews'][number];
type Feedback = Exclude<Awaited<ReturnType<typeof generateRiskAiReview>>, 'saved'>;
type Target = Parameters<typeof listRiskAiReviews>[0];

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
  const [data, setData] = useState<Data | null>();
  const [feedback, setFeedback] = useState<Feedback>();
  const [selectedId, setSelectedId] = useState('');
  const [pending, setPending] = useState<'generating' | 'deciding'>();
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

  async function run(work: () => Promise<Feedback | 'saved'>, kind: NonNullable<typeof pending>) {
    setFeedback(undefined);
    setPending(kind);
    try {
      const result = await work();
      if (result !== 'saved') setFeedback(result);
      if (result === 'saved' || result === 'stale') {
        const updated = await listRiskAiReviews(target);
        setData(updated.status === 'ready' ? updated : null);
        if (result === 'saved' && kind === 'generating') setSelectedId('');
      }
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  const feedbackText = feedback
    ? (feedback === 'stale' || feedback === 'tooLarge' ? t[feedback] : reviewT[feedback])
    : undefined;

  return (
    <AiReviewPanel
      reviews={data === undefined ? undefined : data?.reviews ?? null}
      selectedId={selectedId}
      onSelectId={setSelectedId}
      showControls
      canGenerate={Boolean(data)}
      canDecide={Boolean(data)}
      contextLabel={t.context}
      limitsLabel={t.limits}
      startLabel={t.start}
      staleLabel={t.stale}
      feedbackText={feedbackText}
      pending={pending}
      className="space-y-2 pt-2"
      onGenerate={() => void run(() => generateRiskAiReview(target, lang), 'generating')}
      onDecide={(id, decision, note) => void run(() => decideRiskAiReview(target, id, decision, note), 'deciding')}
      renderReview={(review) => <ReviewContent review={review} />}
    />
  );
}
