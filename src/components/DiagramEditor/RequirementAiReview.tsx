'use client';

import { useEffect, useState } from 'react';
import { decideRequirementAiReview, generateRequirementAiReview, listRequirementAiReviews } from '@/actions/requirementAiReviews';
import { AiReviewPanel } from '@/components/AI/AiReviewPanel';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { useVerificationT } from '@/i18n/verification';

type Data = Awaited<ReturnType<typeof listRequirementAiReviews>>;
type Row = NonNullable<Data>['reviews'][number];
type Feedback = Exclude<Awaited<ReturnType<typeof generateRequirementAiReview>>, 'saved'>;

function ReviewContent({ review }: { review: Row }) {
  const { t } = useRequirementAiReviewT();
  const verification = useVerificationT();
  const { requirement, tests, evidence } = review.facts;
  return <>
    {review.points.length ? <ul className="space-y-2">
      {review.points.map((point, index) => <li key={index} className="break-words rounded border border-[#e5e1d8] bg-white p-2 text-sm">
        <p className="text-xs font-medium text-[#6b6460]">{t.areas[point.area]} · {point.sources.join(', ')}</p>
        <p className="my-1 whitespace-pre-wrap">{point.observation}</p>
        <p className="whitespace-pre-wrap"><strong>{t.nextStep} </strong>{point.nextStep}</p>
      </li>)}
    </ul> : <p className="text-sm">{t.noPoints}</p>}
    <details className="break-words text-xs">
      <summary className="cursor-pointer font-medium">{t.snapshot}</summary>
      <dl className="space-y-1 py-1">
        <div><dt className="font-medium">R · {t.requirement} · {requirement.title}</dt>
          {[requirement.rationale, requirement.acceptanceCriteria, requirement.verificationMethod].filter(Boolean).map((text, index) =>
            <dd key={index} className="whitespace-pre-wrap">{text}</dd>)}
        </div>
        {tests.map((test) => <div key={test.ref}><dt className="inline font-medium">{test.ref} · {t.test} </dt>
          <dd className="inline">{test.title && `${test.title} · `}{test.status === 'missing' ? t.missing : verification.testStatuses[test.status]}</dd>
        </div>)}
        {evidence.map((file) => <div key={file.ref}><dt className="inline font-medium">{file.ref} · {t.attachment} </dt>
          <dd className="inline">{file.available ? t.available : t.missing}</dd>
        </div>)}
      </dl>
    </details>
  </>;
}

export function RequirementAiReview({ projectId, versionId, requirementId, revision, editable }: {
  projectId: string; versionId: string; requirementId: string; revision: number; editable: boolean;
}) {
  const { t, lang } = useRequirementAiReviewT();
  const [data, setData] = useState<Data>();
  const [selectedId, setSelectedId] = useState('');
  const [pending, setPending] = useState<'generating' | 'deciding'>();
  const [feedback, setFeedback] = useState<Feedback>();
  const target = { projectId, versionId, requirementId };

  useEffect(() => {
    let active = true;
    listRequirementAiReviews({ projectId, versionId, requirementId })
      .then((result) => { if (active) setData(result); })
      .catch(() => { if (active) { setData(null); setFeedback('failed'); } });
    return () => { active = false; };
  }, [projectId, versionId, requirementId, revision]);

  async function run(work: () => Promise<Feedback | 'saved'>, kind: NonNullable<typeof pending>) {
    setPending(kind);
    setFeedback(undefined);
    try {
      const result = await work();
      if (result !== 'saved') setFeedback(result);
      if (result === 'saved' || result === 'stale') {
        setData(await listRequirementAiReviews(target));
        if (kind === 'generating' && result === 'saved') setSelectedId('');
      }
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  return (
    <AiReviewPanel
      reviews={data === undefined ? undefined : data?.reviews ?? null}
      selectedId={selectedId}
      onSelectId={setSelectedId}
      showControls={editable}
      canGenerate={Boolean(data?.current)}
      canDecide={Boolean(editable && data?.current)}
      contextLabel={t.context}
      limitsLabel={t.limits}
      startLabel={t.start}
      staleLabel={t.stale}
      feedbackText={feedback ? t[feedback] : undefined}
      pending={pending}
      className="mt-3 space-y-3 rounded-md border border-[#e5e1d8] bg-[#faf9f7] p-3"
      onGenerate={() => void run(() => generateRequirementAiReview(target, lang), 'generating')}
      onDecide={(id, decision, note) => void run(() => decideRequirementAiReview(target, id, decision, note), 'deciding')}
      renderReview={(review) => <ReviewContent review={review} />}
    />
  );
}
