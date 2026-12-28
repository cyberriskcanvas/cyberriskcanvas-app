'use client';

import { useEffect, useState } from 'react';
import { listRiskAssessmentHistory } from '@/actions/riskAssessmentHistory';
import { useRiskAssessmentHistoryT } from '@/i18n/riskAssessmentHistory';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { formatLocalDateTime } from '@/utils/dateFormat';
import type { AssessmentSnapshot } from '@/utils/riskAssessmentHistory';

type Page = Awaited<ReturnType<typeof listRiskAssessmentHistory>>;
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#eeeae4] disabled:opacity-50';

export function RiskAssessmentHistory({ diagramId, target }: {
  diagramId: string;
  target?: { componentId: string; riskId: string };
}) {
  const { t, lang } = useRiskAssessmentHistoryT();
  const assessmentT = useRiskAssessmentT();
  const [page, setPage] = useState<Page | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const ratings = [
    ['original', assessmentT.original],
    ['target', assessmentT.targetRisk],
    ['residual', assessmentT.residual],
  ] as const;

  const componentId = target?.componentId;
  const riskId = target?.riskId;
  useEffect(() => {
    if (!componentId || !riskId) return;
    let active = true;
    setPage(null);
    setFailed(false);
    listRiskAssessmentHistory(diagramId, { componentId, riskId })
      .then((result) => { if (active) { setPage(result); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [diagramId, componentId, riskId]);

  async function load(before?: string) {
    setPending(true);
    setFailed(false);
    try {
      const result = await listRiskAssessmentHistory(diagramId, target, before);
      setPage((previous) => ({
        ...result, entries: before ? [...(previous?.entries ?? []), ...result.entries] : result.entries,
      }));
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  function showRating(rating: AssessmentSnapshot[keyof AssessmentSnapshot] | undefined) {
    return rating ? <>
      {rating.likelihood} × {rating.impact} = {rating.likelihood * rating.impact}
      {rating.rationale && <span className="block whitespace-pre-wrap break-words">{rating.rationale}</span>}
    </> : t.absent;
  }

  const contents = <div className="mt-2 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[#6b6460]">{t.hint}</p>
        <button type="button" className={button} disabled={pending} onClick={() => load()}>{t.refresh}</button>
      </div>
      {(pending || (target && !page && !failed)) && <p role="status">{t.loading}</p>}
      {failed && <p role="alert" className="text-red-700">{t.failed}</p>}
      {page?.entries.length === 0 && <p role="status">{t.empty}</p>}
      {!!page?.entries.length && <ol className="max-h-96 space-y-2 overflow-auto">
        {page.entries.map((entry) => (
          <li key={entry.sequence} className="space-y-1 rounded-md border border-[#eeeae4] p-2">
            <p className="font-medium">
              {!target && <>{entry.componentName} · {entry.riskName} · </>}
              {entry.before ? (entry.after ? t.updated : t.removed) : t.added}
            </p>
            <p className="text-[#6b6460]">
              <time dateTime={entry.recordedAt.toISOString()}>{formatLocalDateTime(entry.recordedAt, lang, 'medium')}</time>
              {' · '}{entry.actorName}{entry.versionNumber !== null && ` · v${entry.versionNumber}`}
            </p>
            {ratings.map(([field, label]) => {
              const before = entry.before?.[field];
              const after = entry.after?.[field];
              if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return null;
              return <div key={field} className="grid gap-1 border-t border-[#eeeae4] pt-1 sm:grid-cols-3">
                <p className="font-medium">{label}</p>
                <p><span className="font-medium">{t.before} </span>{showRating(before)}</p>
                <p><span className="font-medium">{t.after} </span>{showRating(after)}</p>
              </div>;
            })}
          </li>
        ))}
      </ol>}
      {page?.next && <button type="button" className={button} disabled={pending}
        onClick={() => load(page.next)}>{t.more}</button>}
    </div>;
  if (target) return <section aria-label={t.title} className="rounded-lg border border-[#ded9cf] bg-white p-3">{contents}</section>;
  return <details className="rounded-lg border border-[#ded9cf] bg-white p-3" onToggle={(event) => {
    if (event.currentTarget.open && !page && !failed && !pending) void load();
  }}>
    <summary className="cursor-pointer text-sm font-medium">{t.title}</summary>
    {contents}
  </details>;
}
