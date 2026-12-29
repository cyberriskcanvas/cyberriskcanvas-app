'use client';

import { useState } from 'react';
import { AtSign, ChevronDown, ListChecks } from 'lucide-react';
import { useMeasureDiscussionT } from '@/i18n/measureDiscussion';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { usePortfolioT } from '@/i18n/portfolio';
import { cn } from '@/utils/cn';
import { MyMeasureMentions } from './MyMeasureMentions';
import { MyMeasures } from './MyMeasures';

export function MyTasks() {
  const { t: ptf } = usePortfolioT();
  const { t: mt } = useMeasurePlanningT();
  const { t: dt } = useMeasureDiscussionT();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'measures' | 'mentions'>('measures');
  const [reminderCount, setReminderCount] = useState(0);
  const [mentionCount, setMentionCount] = useState<string | null>(null);

  return (
    <details className="group mb-4 rounded-xl border border-[#e5e1d8] bg-white"
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#1a1917] hover:bg-[#faf9f7]">
        <ListChecks size={17} className="shrink-0" aria-hidden="true" />
        {ptf.myTasks}
        {reminderCount > 0 && (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
            {mt.deadlines.reminderCount(reminderCount)}
          </span>
        )}
        {mentionCount && (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800">
            <AtSign size={12} aria-hidden="true" />
            {dt.newCount(mentionCount)}
          </span>
        )}
        <ChevronDown size={16} className="ml-auto shrink-0 text-[#6b6460] group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className={open ? undefined : 'hidden'}>
        <div className="flex flex-wrap gap-1 border-t border-[#eeeae4] px-4 py-2">
          <button type="button" aria-pressed={tab === 'measures'} onClick={() => setTab('measures')}
            className={cn('rounded-md px-2.5 py-1 text-xs font-medium',
              tab === 'measures' ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#f4f1ec]')}>
            {mt.personal.title}
          </button>
          <button type="button" aria-pressed={tab === 'mentions'} onClick={() => setTab('mentions')}
            className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium',
              tab === 'mentions' ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#f4f1ec]')}>
            {dt.inbox}
            {mentionCount && <span className="rounded-full bg-indigo-100 px-1.5 text-[10px] text-indigo-800">{mentionCount}</span>}
          </button>
        </div>
        <div className={tab === 'measures' ? undefined : 'hidden'}>
          <MyMeasures embedded onReminderCount={setReminderCount} />
        </div>
        <div className={tab === 'mentions' ? undefined : 'hidden'}>
          <MyMeasureMentions embedded onCount={setMentionCount} />
        </div>
      </div>
    </details>
  );
}
