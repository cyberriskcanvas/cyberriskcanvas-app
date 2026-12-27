'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { decideManagementSummary, generateManagementSummary, listManagementSummaries } from '@/actions/managementAi';
import type { PortfolioRow } from '@/actions/portfolio';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { AiReviewDecisionForm } from '@/components/AI/AiReviewDecisionForm';
import { useManagementAiT } from '@/i18n/managementAi';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { managementSources } from '@/lib/managementAi';

type List = Awaited<ReturnType<typeof listManagementSummaries>>;
type Summary = NonNullable<List>['summaries'][number];
type Feedback = Exclude<Awaited<ReturnType<typeof generateManagementSummary>>, 'saved'>;
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const select = 'mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white p-2 text-sm';

export function ManagementAiSummary({ rows }: { rows: PortfolioRow[] }) {
  const t = useManagementAiT();
  const [opened, setOpened] = useState(false);
  const [projectId, setProjectId] = useState('');
  const selectedProjectId = rows.find((row) => row.projectId === projectId)?.projectId ?? '';
  if (!rows.length) return null;
  return <details onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}
    className="mb-4 rounded-lg border border-[#e5e1d8] bg-[#faf9f7] p-3">
    <summary className="cursor-pointer text-sm font-semibold">{t.title}</summary>
    {opened && <div className="mt-3 space-y-3">
      <label className="block text-xs font-medium">{t.product}
        <select aria-label={t.product} className={select} value={selectedProjectId} onChange={(event) => setProjectId(event.target.value)}>
          <option value="">{t.choose}</option>
          {rows.map((row) => <option key={row.projectId} value={row.projectId}>{row.name}</option>)}
        </select>
      </label>
      {selectedProjectId && <ProductSummary key={selectedProjectId} projectId={selectedProjectId} />}
    </div>}
  </details>;
}

function ProductSummary({ projectId }: { projectId: string }) {
  const t = useManagementAiT();
  const { t: reviewT, lang } = useRequirementAiReviewT();
  const config = useAiAvailability();
  const [data, setData] = useState<List>();
  const [selectedId, setSelectedId] = useState('');
  const [pending, setPending] = useState<'generating' | 'deciding'>();
  const [feedback, setFeedback] = useState<Feedback>();

  useEffect(() => {
    let active = true;
    listManagementSummaries(projectId).then((result) => {
      if (active) setData(result);
    }).catch(() => { if (active) { setData(null); setFeedback('failed'); } });
    return () => { active = false; };
  }, [projectId]);

  const selected = data?.summaries.find(({ id }) => id === selectedId) ?? data?.summaries[0];
  const decisionLabel = (decision: string | null) =>
    decision === 'accepted' ? reviewT.accepted : decision === 'dismissed' ? reviewT.dismissed : reviewT.pending;

  async function run(work: () => Promise<Feedback | 'saved'>, kind: NonNullable<typeof pending>) {
    setPending(kind);
    setFeedback(undefined);
    try {
      const result = await work();
      if (result !== 'saved') setFeedback(result);
      if (result === 'saved' || result === 'stale') {
        setData(await listManagementSummaries(projectId));
        if (result === 'saved' && kind === 'generating') setSelectedId('');
      }
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  return <div className="space-y-3">
    {data?.writable && <div className="space-y-2">
      <AiModelInfo config={config} context={t.context} light />
      {!data.ready && <p className="text-xs text-[#6b6460]">{t.noVersion}</p>}
      <button type="button" className={button} disabled={!config || !data.ready || !!pending}
        onClick={() => void run(() => generateManagementSummary(projectId, lang), 'generating')}>
        {pending === 'generating' ? reviewT.generating : t.start}
      </button>
    </div>}
    {feedback && <p role="alert" className="text-xs text-amber-900">{feedback === 'stale' ? t.stale : reviewT[feedback]}</p>}
    {data === undefined && <p role="status" className="text-xs">{reviewT.loading}</p>}
    {data && !selected && <p className="text-xs text-[#6b6460]">{reviewT.noReviews}</p>}
    {selected && <>
      <label className="block text-xs font-medium">{reviewT.history}
        <select aria-label={reviewT.history} className={select} value={selected.id} disabled={!!pending} onChange={(event) => setSelectedId(event.target.value)}>
          {data?.summaries.map((row) => <option key={row.id} value={row.id}>
            {new Date(row.createdAt).toLocaleString(lang)} · {row.model} · {decisionLabel(row.decision)}
          </option>)}
        </select>
      </label>
      {selected.stale && feedback !== 'stale' && <p role="status" className="text-xs text-amber-900">{t.stale}</p>}
      <SummaryContent key={`content-${selected.id}`} summary={selected} />
      {selected.decision ? <div className="break-words rounded border border-[#e5e1d8] bg-white p-2 text-xs">
        <p className="font-medium">{decisionLabel(selected.decision)}</p>
        {selected.reviewedAt && <p className="text-[#6b6460]">{selected.reviewedBy} · {new Date(selected.reviewedAt).toLocaleString(lang)}</p>}
        <p className="whitespace-pre-wrap">{selected.decisionNote}</p>
      </div> : data?.writable && <AiReviewDecisionForm key={selected.id} stale={selected.stale} busy={!!pending}
        onDecide={(decision, note) => void run(() => decideManagementSummary(projectId, selected.id, decision, note), 'deciding')} />}
    </>}
  </div>;
}

function SummaryContent({ summary }: { summary: Summary }) {
  const t = useManagementAiT();
  const { t: reviewT, lang } = useRequirementAiReviewT();
  const sourceId = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const { facts, points } = summary;
  function showSource(source: string) {
    if (details.current) details.current.open = true;
    document.getElementById(sourceId + source)?.focus();
  }
  const format = (value: number | boolean | keyof typeof t.values | null) =>
    typeof value === 'number' ? value.toLocaleString(lang) : t.values[value === null ? 'unknown' : value === true ? 'yes' : value === false ? 'no' : value];

  return <>
    {points.length ? <ul className="space-y-2">
      {points.map((point, index) => <li key={index} className="space-y-1 break-words rounded border border-[#e5e1d8] bg-white p-2 text-sm">
        <p className="text-xs font-medium text-[#6b6460]">{t.areas[point.area]}</p>
        <p className="whitespace-pre-wrap">{point.observation}</p>
        <p className="whitespace-pre-wrap"><strong>{reviewT.nextStep} </strong>{point.nextStep}</p>
        <ul className="flex flex-wrap gap-1">
          {managementSources.filter((source) => point.sources.includes(source)).map((source) =>
            <li key={source}><button type="button" className={button} onClick={() => showSource(source)}>{t.sources[source]}</button></li>)}
        </ul>
      </li>)}
    </ul> : <p className="text-xs">{reviewT.noPoints}</p>}
    <details ref={details} className="rounded border border-[#e5e1d8] bg-white p-2 text-xs">
      <summary className="cursor-pointer font-medium">{t.snapshot}</summary>
      <dl className="mt-2 space-y-1">
        <div className="flex justify-between gap-2"><dt>{t.version}</dt><dd>{format(facts.version)}</dd></div>
        <div className="flex justify-between gap-2"><dt>{t.metrics.previouslyReleased}</dt><dd>{format(facts.previouslyReleased)}</dd></div>
      </dl>
      {managementSources.map((source) => <div key={source} className="mt-2 border-t border-[#e5e1d8] pt-2">
        <h3 id={sourceId + source} tabIndex={-1} className="font-semibold">{t.sources[source]}</h3>
        <dl className="mt-1 space-y-1">
          {Object.entries(facts[source]).map(([metric, value]) => <div key={metric} className="flex justify-between gap-2">
            <dt>{t.metrics[metric as keyof typeof t.metrics]}</dt><dd>{format(value)}</dd>
          </div>)}
        </dl>
      </div>)}
    </details>
  </>;
}
