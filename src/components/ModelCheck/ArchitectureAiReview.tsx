'use client';

import { useEffect, useState } from 'react';
import { decideArchitectureAiReview, generateArchitectureAiReview, listArchitectureAiReviews } from '@/actions/architectureAiReviews';
import { AiReviewPanel } from '@/components/AI/AiReviewPanel';
import { useArchitectureAiReviewT } from '@/i18n/architectureAiReview';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';

const button = 'rounded-md border border-[#ded9cf] bg-white px-2 py-1 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
type Data = Awaited<ReturnType<typeof listArchitectureAiReviews>>;
type Row = NonNullable<Data>['reviews'][number];
type Feedback = Exclude<Awaited<ReturnType<typeof generateArchitectureAiReview>>, 'saved'>;

function Findings({ review, onShow }: { review: Row; onShow: (nodeIds: string[], edgeIds: string[]) => void }) {
  const t = useArchitectureAiReviewT();
  const { t: reviewT } = useRequirementAiReviewT();
  const { diagram, operatingEnvironment, zones, interfaces, components } = review.facts;
  const labels = new Map([
    ['D', `${t.diagram} · ${diagram.name || t.unspecified}`],
    ['P', `${t.profile} · ${operatingEnvironment.preset ?? t.unspecified}`],
    ...components.map(({ ref, label }) => [ref, `${t.component} · ${label || t.unspecified}`] as const),
    ...zones.map(({ ref, label }) => [ref, `${t.zone} · ${label || t.unspecified}`] as const),
  ]);
  for (const { ref, source, target, protocol } of interfaces) {
    labels.set(ref, `${t.interface} · ${source} → ${target}${protocol ? ` · ${protocol}` : ''}`);
  }
  return <>
    {review.points.length ? <ul className="space-y-2">
      {review.points.map((point, index) => {
        const citedNodes = [...point.sources];
        for (const link of interfaces) {
          if (point.sources.includes(link.ref)) citedNodes.push(link.source, link.target);
        }
        const nodeIds = [...new Set(citedNodes.flatMap((source) => review.targets.nodes[source] ? [review.targets.nodes[source]] : []))];
        const edgeIds = point.sources.flatMap((source) => review.targets.edges[source] ? [review.targets.edges[source]] : []);
        return <li key={index} className="space-y-1 break-words rounded border border-[#e5e1d8] bg-white p-2 text-xs">
          <p className="font-medium text-[#6b6460]">{t.areas[point.area]}</p>
          <p className="whitespace-pre-wrap">{point.observation}</p>
          <p className="whitespace-pre-wrap"><strong>{reviewT.nextStep} </strong>{point.nextStep}</p>
          <ul className="text-[#6b6460]">{point.sources.map((ref) => <li key={ref}>{ref} · {labels.get(ref)}</li>)}</ul>
          {!review.stale && !!(nodeIds.length || edgeIds.length) && <button type="button" className={button}
            onClick={() => onShow(nodeIds, edgeIds)}>{t.show}</button>}
        </li>;
      })}
    </ul> : <p className="text-xs">{reviewT.noPoints}</p>}
    <details className="break-words text-xs">
      <summary className="cursor-pointer font-medium">{reviewT.snapshot}</summary>
      <dl className="space-y-1 py-1">
        <div><dt className="font-medium">D · {t.diagram}</dt><dd>{diagram.name || t.unspecified}</dd></div>
        <div><dt className="font-medium">P · {labels.get('P')}</dt>
          <dd>{t.assumptions} · {operatingEnvironment.assumptions.join(', ') || t.unspecified}</dd>
        </div>
        {components.map(({ ref, type, componentType, scope, zone, description }) => <div key={ref}>
          <dt className="font-medium">{ref} · {labels.get(ref)}</dt>
          <dd>{[type, componentType, scope, zone].filter(Boolean).join(' · ')}</dd>
          {description && <dd className="whitespace-pre-wrap">{description}</dd>}
        </div>)}
        {zones.map(({ ref, type, preset, assumptions }) => <div key={ref}>
          <dt className="font-medium">{ref} · {labels.get(ref)}</dt>
          <dd>{[type, preset, ...assumptions].filter(Boolean).join(' · ') || t.unspecified}</dd>
        </div>)}
        {interfaces.map(({ ref, port, encrypted, description }) => <div key={ref}>
          <dt className="font-medium">{ref} · {labels.get(ref)}{port !== null && ` · ${port}`}</dt>
          <dd>{t.encryption} · {encrypted === null ? t.unspecified : encrypted ? t.encrypted : t.unencrypted}</dd>
          {description && <dd className="whitespace-pre-wrap">{description}</dd>}
        </div>)}
      </dl>
    </details>
  </>;
}

export function ArchitectureAiReview({ projectId, versionId, diagramId, editable, onShow }: {
  projectId: string; versionId: string; diagramId: string; editable: boolean;
  onShow: (nodeIds: string[], edgeIds: string[]) => void;
}) {
  const t = useArchitectureAiReviewT();
  const { t: reviewT, lang } = useRequirementAiReviewT();
  const [data, setData] = useState<Data>();
  const [selectedId, setSelectedId] = useState('');
  const [pending, setPending] = useState<'generating' | 'deciding'>();
  const [feedback, setFeedback] = useState<Feedback>();
  const target = { projectId, versionId, diagramId };

  useEffect(() => {
    let active = true;
    listArchitectureAiReviews({ projectId, versionId, diagramId })
      .then((result) => { if (active) setData(result); })
      .catch(() => { if (active) { setData(null); setFeedback('failed'); } });
    return () => { active = false; };
  }, [projectId, versionId, diagramId]);

  async function run(work: () => Promise<Feedback | 'saved'>, kind: NonNullable<typeof pending>) {
    setPending(kind);
    setFeedback(undefined);
    try {
      const result = await work();
      if (result !== 'saved') setFeedback(result);
      if (result === 'saved' || result === 'stale') {
        setData(await listArchitectureAiReviews(target));
        if (kind === 'generating' && result === 'saved') setSelectedId('');
      }
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  const feedbackText = feedback
    ? (feedback === 'stale' || feedback === 'tooLarge' || feedback === 'emptyDiagram' ? t[feedback] : reviewT[feedback])
    : undefined;

  return (
    <AiReviewPanel
      reviews={data === undefined ? undefined : data?.reviews ?? null}
      selectedId={selectedId}
      onSelectId={setSelectedId}
      showControls={editable}
      canGenerate={Boolean(data?.ready)}
      canDecide={editable}
      contextLabel={t.context}
      limitsLabel={t.limits}
      startLabel={t.start}
      staleLabel={t.stale}
      emptyReadyNote={data && !data.ready ? t.emptyDiagram : undefined}
      feedbackText={feedbackText}
      pending={pending}
      compact
      className="space-y-2 border-t border-[#e5e1d8] pt-2"
      onGenerate={() => void run(() => generateArchitectureAiReview(target, lang), 'generating')}
      onDecide={(id, decision, note) => void run(() => decideArchitectureAiReview(target, id, decision, note), 'deciding')}
      renderReview={(review) => <Findings review={review} onShow={onShow} />}
    />
  );
}
