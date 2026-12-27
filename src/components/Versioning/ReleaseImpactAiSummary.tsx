'use client';

import { useEffect, useState } from 'react';
import { decideReleaseImpactAiSummary, generateReleaseImpactAiSummary, listReleaseImpactAiSummaries } from '@/actions/releaseImpactAi';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { AiReviewDecisionForm } from '@/components/AI/AiReviewDecisionForm';
import { useReleaseImpactAiT } from '@/i18n/releaseImpactAi';
import { useReleaseImpactT } from '@/i18n/releaseImpact';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import type { ReleaseImpactItem } from '@/utils/releaseImpact';

type List = Awaited<ReturnType<typeof listReleaseImpactAiSummaries>>;
type Feedback = Exclude<Awaited<ReturnType<typeof generateReleaseImpactAiSummary>>, 'saved'>;
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';

export function ReleaseImpactAiSummary({ projectId, versionId, writable, items, reviewCount, onShow }: {
  projectId: string; versionId: string; writable: boolean; items: ReleaseImpactItem[]; reviewCount: number;
  onShow: (itemId: string) => void;
}) {
  const t = useReleaseImpactAiT();
  const checklistT = useReleaseImpactT();
  const { t: reviewT, lang } = useRequirementAiReviewT();
  const config = useAiAvailability();
  const [summaries, setSummaries] = useState<List>();
  const [selectedId, setSelectedId] = useState('');
  const [pending, setPending] = useState<'generating' | 'deciding'>();
  const [feedback, setFeedback] = useState<Feedback>();
  const target = { projectId, versionId };

  useEffect(() => {
    let active = true;
    listReleaseImpactAiSummaries({ projectId, versionId }).then((result) => {
      if (active) setSummaries(result);
    }).catch(() => { if (active) { setSummaries(null); setFeedback('failed'); } });
    return () => { active = false; };
  }, [projectId, versionId, reviewCount]);

  const selected = summaries?.find(({ id }) => id === selectedId) ?? summaries?.[0];
  const byId = new Map(items.map((item) => [item.id, item]));

  async function run(work: () => Promise<Feedback | 'saved'>, kind: NonNullable<typeof pending>) {
    setPending(kind);
    setFeedback(undefined);
    try {
      const result = await work();
      if (result !== 'saved') setFeedback(result);
      if (result === 'saved' || result === 'stale') {
        setSummaries(await listReleaseImpactAiSummaries(target));
        if (result === 'saved' && kind === 'generating') setSelectedId('');
      }
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  return <section className="space-y-2 border-t border-[#e5e1d8] pt-2">
    {writable && <div className="space-y-2">
      <AiModelInfo config={config} context={t.context} light />
      {config && <p className="text-xs text-[#6b6460]">{t.limits}</p>}
      <button type="button" className={button} disabled={!config || !!pending || !summaries}
        onClick={() => void run(() => generateReleaseImpactAiSummary(target, lang), 'generating')}>
        {pending === 'generating' ? reviewT.generating : t.start}
      </button>
    </div>}
    {feedback && <p role="alert" className="text-xs text-amber-900">{feedback === 'stale' ? t.stale : reviewT[feedback]}</p>}
    {summaries === undefined && <p role="status" className="text-xs">{reviewT.loading}</p>}
    {summaries && !selected && <p className="text-xs text-[#6b6460]">{reviewT.noReviews}</p>}
    {selected && <div className="space-y-2">
      <label className="block text-xs font-medium">{reviewT.history}
        <select aria-label={reviewT.history} value={selected.id} disabled={!!pending} onChange={(event) => setSelectedId(event.target.value)}
          className="mt-1 block w-full rounded-md border border-[#ded9cf] bg-white p-2 text-sm">
          {summaries?.map((row) => <option key={row.id} value={row.id}>
            {new Date(row.createdAt).toLocaleString(lang)} · {row.model} · {row.decision === 'accepted' ? reviewT.accepted : row.decision === 'dismissed' ? reviewT.dismissed : reviewT.pending}
          </option>)}
        </select>
      </label>
      {selected.stale && feedback !== 'stale' && <p className="text-xs text-amber-900">{t.stale}</p>}
      <p className="text-xs text-[#6b6460]">{t.compared(selected.facts.items.length, selected.facts.total)}</p>
      {selected.points.length ? <ul className="space-y-2">
        {selected.points.map((point, index) => <li key={index} className="space-y-1 break-words rounded border border-[#e5e1d8] bg-white p-2 text-sm">
          <p className="text-xs font-medium text-[#6b6460]">{t.areas[point.area]}</p>
          <p className="whitespace-pre-wrap">{point.observation}</p>
          <p className="whitespace-pre-wrap"><strong>{reviewT.nextStep} </strong>{point.nextStep}</p>
          <ul className="flex flex-wrap gap-1">
            {point.sources.map((ref) => {
              const item = byId.get(selected.refs[ref]);
              return item && <li key={ref}><button type="button" className={button} title={t.show} onClick={() => onShow(item.id)}>
                {ref} · {checklistT.kinds[item.kind]} · {item.label || checklistT.product}
              </button></li>;
            })}
          </ul>
        </li>)}
      </ul> : <p className="text-xs">{reviewT.noPoints}</p>}
      {selected.decision ? <div className="break-words rounded border border-[#e5e1d8] bg-white p-2 text-xs">
        <p className="font-medium">{selected.decision === 'accepted' ? reviewT.accepted : reviewT.dismissed}</p>
        {selected.reviewedAt && <p className="text-[#6b6460]">{selected.reviewedBy} · {new Date(selected.reviewedAt).toLocaleString(lang)}</p>}
        <p className="whitespace-pre-wrap">{selected.decisionNote}</p>
      </div> : writable && <AiReviewDecisionForm key={selected.id} stale={selected.stale} busy={!!pending}
        onDecide={(decision, note) => void run(() => decideReleaseImpactAiSummary(target, selected.id, decision, note), 'deciding')} />}
    </div>}
  </section>;
}
