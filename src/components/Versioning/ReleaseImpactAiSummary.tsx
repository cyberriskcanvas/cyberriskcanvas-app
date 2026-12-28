'use client';

import { useEffect, useState } from 'react';
import { decideReleaseImpactAiSummary, generateReleaseImpactAiSummary, listReleaseImpactAiSummaries } from '@/actions/releaseImpactAi';
import { AiReviewPanel } from '@/components/AI/AiReviewPanel';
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

  return (
    <AiReviewPanel
      reviews={summaries}
      selectedId={selectedId}
      onSelectId={setSelectedId}
      showControls={writable}
      canGenerate={Boolean(summaries)}
      canDecide={writable}
      contextLabel={t.context}
      limitsLabel={t.limits}
      startLabel={t.start}
      staleLabel={t.stale}
      feedbackText={feedback ? (feedback === 'stale' ? t.stale : reviewT[feedback]) : undefined}
      pending={pending}
      compact
      className="space-y-2 border-t border-[#e5e1d8] pt-2"
      onGenerate={() => void run(() => generateReleaseImpactAiSummary(target, lang), 'generating')}
      onDecide={(id, decision, note) => void run(() => decideReleaseImpactAiSummary(target, id, decision, note), 'deciding')}
      renderReview={(selected) => <>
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
      </>}
    />
  );
}
