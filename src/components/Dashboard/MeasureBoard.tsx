'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useMeasureDiscussionT } from '@/i18n/measureDiscussion';
import { useMeasureJiraT } from '@/i18n/measureJira';
import { cn } from '@/utils/cn';
import type { MeasureEvidenceFile } from '@/utils/measureEvidence';
import type { MeasureReviewStatus } from '@/utils/measureReview';
import type { MeasureJiraLink } from '@/utils/measureJira';
import { measureCanvasHref, measurePlanStatus, measureStatuses, measureTargetKey, type MeasureWorkFilter, type MeasureWorkItem } from '@/utils/measurePlanning';
import { MeasureVerificationSummary } from './MeasureVerificationSummary';
import { MeasureDeadline } from './MeasureDeadline';
import { MeasureAssignee } from './MeasureAssignee';
import type { MeasureAttention } from '@/utils/measureDeadlines';

type BoardItem = MeasureWorkItem & { evidenceFiles: MeasureEvidenceFile[]; reviewStatus: MeasureReviewStatus; jira: MeasureJiraLink | null };
type MovableStatus = Exclude<BoardItem['plan']['status'], 'risk-accepted'>;
const movableStatuses = measureStatuses.filter((status) => status !== 'risk-accepted');
const columnColor = { open: 'border-l-red-500', 'in-progress': 'border-l-amber-500', mitigated: 'border-l-green-600', 'risk-accepted': 'border-l-orange-600' };
const actionClass = 'text-left font-medium text-indigo-700 hover:underline disabled:opacity-50';

export function MeasureBoard({ entries, linkedKey, canEdit, frozen, showOverdue, disabled, dateFormat, onMove, onEdit, onHistory, onVerification, onDiscussion, canSyncJira, onJira }: {
  entries: { item: BoardItem; filters: MeasureWorkFilter[]; attention: MeasureAttention | null }[];
  linkedKey: string | null;
  canEdit: boolean;
  frozen: boolean;
  showOverdue: boolean;
  disabled: boolean;
  dateFormat: Intl.DateTimeFormat;
  onMove: (item: BoardItem, status: MovableStatus) => Promise<boolean>;
  onEdit: (item: BoardItem) => void;
  onHistory: (item: BoardItem) => void;
  onVerification: (item: BoardItem) => void;
  onDiscussion: (item: BoardItem) => void;
  canSyncJira: boolean;
  onJira: (item: BoardItem) => void;
}) {
  const { t } = useMeasurePlanningT();
  const { t: discussionT } = useMeasureDiscussionT();
  const { t: jiraT } = useMeasureJiraT();
  const id = useId();
  const cards = useRef(new Map<string, HTMLLIElement>());
  const [movedCard, setMovedCard] = useState<{ key: string } | null>(null);
  const linkedVisible = entries.some(({ item }) => measureTargetKey(item) === linkedKey);

  useEffect(() => {
    if (linkedKey && linkedVisible) cards.current.get(linkedKey)?.focus();
  }, [linkedKey, linkedVisible]);
  useEffect(() => {
    if (movedCard) cards.current.get(movedCard.key)?.focus();
  }, [movedCard]);

  return (
    <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
      {measureStatuses.map((status) => {
        const column = entries.filter(({ item }) => measurePlanStatus(item.plan) === status);
        const heading = `${id}-${status}`;
        return (
          <section key={status} aria-labelledby={heading} className="min-w-0 rounded-lg border border-[#e5e1d8] bg-[#f4f1ec] p-2.5">
            <header className={cn('flex items-center justify-between gap-2 border-l-2 px-2 py-1', columnColor[status])}>
              <h3 id={heading} className="text-sm font-semibold text-[#1a1917]">{t.statuses[status]}</h3>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-[#6b6460]">{column.length}</span>
            </header>
            {column.length === 0 ? <p className="px-2 pt-2.5 pb-1 text-xs text-[#6b6460]">{t.board.empty}</p> : (
              <ul className="mt-2 space-y-2">
                {column.map(({ item, filters, attention }) => {
                  const key = measureTargetKey(item);
                  const linked = key === linkedKey;
                  const archivedOverdue = frozen && showOverdue && filters.includes('overdue');
                  return (
                    <li key={key} tabIndex={-1} aria-current={linked ? true : undefined}
                      ref={(node) => { if (node) cards.current.set(key, node); else cards.current.delete(key); }}
                      className={cn('space-y-2 rounded-md border bg-white p-3 break-words', linked ? 'border-indigo-500' : 'border-[#e5e1d8]')}>
                      <div>
                        <h4 className="text-sm font-semibold text-[#1a1914]">{item.title}</h4>
                        <p className="text-xs text-[#6b6460]">{item.diagramName} · {item.componentLabel}</p>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#6b6460]">
                        <MeasureAssignee plan={item.plan} dateFormat={dateFormat} />
                        {item.plan.dueDate && <MeasureDeadline dueDate={item.plan.dueDate} attention={attention}
                          archivedOverdue={archivedOverdue} dateFormat={dateFormat} />}
                      </div>
                      <div className="text-xs"><MeasureVerificationSummary item={item} onOpen={() => onVerification(item)} /></div>
                      {item.jira && <button type="button" onClick={() => onJira(item)} disabled={disabled}
                        className={cn('max-w-full break-words text-xs', actionClass)}>
                        {item.jira.issueKey} · {item.jira.issueStatus}
                      </button>}
                      <div className="space-y-2 border-t border-[#eeeae4] pt-2 text-xs">
                        {canEdit && status !== 'risk-accepted' && (
                          <select aria-label={t.board.moveLabel(item.title)} value="" disabled={disabled}
                            className="w-full rounded-md border border-[#ded9cf] bg-white px-1.5 py-1.5 disabled:opacity-60"
                            onChange={async (event) => {
                              const next = movableStatuses.find((value) => value === event.target.value);
                              if (next && await onMove(item, next)) setMovedCard({ key });
                            }}>
                            <option value="" disabled>{t.board.move}</option>
                            {movableStatuses.filter((value) => value !== status).map((value) => (
                              <option key={value} value={value}>{t.statuses[value]}</option>
                            ))}
                          </select>
                        )}
                        {frozen ? (
                          <button type="button" onClick={() => onDiscussion(item)} className={actionClass}>{discussionT.title}</button>
                        ) : <details>
                          <summary className="cursor-pointer font-medium text-[#3d3a36]">{t.actions}</summary>
                          <div className="mt-2 grid justify-items-start gap-2">
                            {canEdit && <button type="button" disabled={disabled} onClick={() => onEdit(item)} className={actionClass}>{t.edit}</button>}
                            {canSyncJira && !item.jira && <button type="button" disabled={disabled} onClick={() => onJira(item)} className={actionClass}>{jiraT.title}</button>}
                            <button type="button" disabled={disabled} onClick={() => onDiscussion(item)} className={actionClass}>{discussionT.title}</button>
                            <button type="button" disabled={disabled} onClick={() => onHistory(item)} className={actionClass}>{t.history.open}</button>
                            <Link prefetch={false} href={measureCanvasHref(item)} className={actionClass}>{t.openCanvas}</Link>
                          </div>
                        </details>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
