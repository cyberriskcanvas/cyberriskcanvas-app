'use client';

import { useEffect, useState } from 'react';
import { decideRequirementAiReview, generateRequirementAiReview, listRequirementAiReviews } from '@/actions/requirementAiReviews';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { useVerificationT } from '@/i18n/verification';
import { requirementReviewDecisionLimit } from '@/lib/requirementAiReview';

const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
type Data = Awaited<ReturnType<typeof listRequirementAiReviews>>;
type Row = NonNullable<Data>['reviews'][number];
type Feedback = Exclude<Awaited<ReturnType<typeof generateRequirementAiReview>>, 'saved'>;

function DecisionForm({ stale, busy, onDecide }: {
  stale: boolean; busy: boolean; onDecide: (decision: 'accepted' | 'dismissed', note: string) => void;
}) {
  const { t } = useRequirementAiReviewT();
  const [note, setNote] = useState('');
  return <div className="space-y-2">
    <label className="block text-xs font-medium">{t.comment}
      <textarea className="mt-1 block w-full rounded-md border border-[#ded9cf] p-2 text-sm" rows={2}
        disabled={busy} value={note} maxLength={requirementReviewDecisionLimit} onChange={(event) => setNote(event.target.value)} />
    </label>
    <div className="flex flex-wrap gap-2">
      {!stale && <button type="button" className={button} disabled={busy || !note.trim()} onClick={() => onDecide('accepted', note)}>{t.accept}</button>}
      <button type="button" className={button} disabled={busy || !note.trim()} onClick={() => onDecide('dismissed', note)}>{t.dismiss}</button>
    </div>
  </div>;
}

function ReviewContent({ review }: { review: Row }) {
  const { t } = useRequirementAiReviewT();
  const verification = useVerificationT();
  const { requirement, tests, evidence } = review.facts;
  return <>
    {review.stale && <p className="text-sm text-amber-900">{t.stale}</p>}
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
  const config = useAiAvailability();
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
  const review = data?.reviews.find((entry) => entry.id === selectedId) ?? data?.reviews[0];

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

  return <section className="mt-3 space-y-3 rounded-md border border-[#e5e1d8] bg-[#faf9f7] p-3">
    {editable && <div className="space-y-2">
      <AiModelInfo config={config} context={t.context} light />
      {config && <p className="text-xs text-[#6b6460]">{t.limits}</p>}
      <button type="button" className={button} disabled={!config || !data?.current || !!pending}
        onClick={() => void run(() => generateRequirementAiReview(target, lang), 'generating')}>
        {pending === 'generating' ? t.generating : t.start}
      </button>
    </div>}
    {feedback && <p role="alert" className="text-sm text-amber-900">{t[feedback]}</p>}
    {data === undefined && <p role="status" className="text-sm">{t.loading}</p>}
    {data && !review && <p className="text-sm text-[#6b6460]">{t.noReviews}</p>}
    {review && <div className="space-y-2">
      <label className="block text-xs font-medium">{t.history}
        <select className="mt-1 block w-full rounded-md border border-[#ded9cf] bg-white p-2 text-sm"
          value={review.id} disabled={!!pending} onChange={(event) => setSelectedId(event.target.value)}>
          {data?.reviews.map((entry) => <option key={entry.id} value={entry.id}>
            {new Date(entry.createdAt).toLocaleString(lang)} · {entry.model} · {entry.decision === 'accepted' ? t.accepted : entry.decision === 'dismissed' ? t.dismissed : t.pending}
          </option>)}
        </select>
      </label>
      <ReviewContent review={review} />
      {review.decision ? <div className="break-words rounded border border-[#e5e1d8] bg-white p-2 text-sm">
        <p className="font-medium">{review.decision === 'accepted' ? t.accepted : t.dismissed}</p>
        {review.reviewedAt && <p className="text-xs text-[#6b6460]">{review.reviewedBy} · {new Date(review.reviewedAt).toLocaleString(lang)}</p>}
        <p className="whitespace-pre-wrap">{review.decisionNote}</p>
      </div> : editable && data?.current && <DecisionForm key={review.id} stale={review.stale} busy={!!pending}
        onDecide={(decision, note) => void run(() => decideRequirementAiReview(target, review.id, decision, note), 'deciding')} />}
    </div>}
  </section>;
}
