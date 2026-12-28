'use client';

import { useId, useState } from 'react';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import type { RiskPlanningChanges } from '@/utils/bulkRiskPlanning';
import { isDateKey } from '@/utils/measurePlanning';
import { ProjectAssigneeField } from './ProjectAssigneeField';

type ChangeMode = 'keep' | 'set' | 'clear';
const changeModes: ChangeMode[] = ['keep', 'set', 'clear'];

export function BulkRiskPlanningForm({ count, projectId, pending, onCancel, onSave }: {
  count: number;
  projectId: string;
  pending: boolean;
  onCancel: () => void;
  onSave: (changes: RiskPlanningChanges) => void;
}) {
  const t = useRiskAssessmentT();
  const ownerModeId = useId();
  const reviewModeId = useId();
  const [ownerMode, setOwnerMode] = useState<ChangeMode>('keep');
  const [reviewMode, setReviewMode] = useState<ChangeMode>('keep');
  const [owner, setOwner] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const valid = (ownerMode !== 'keep' || reviewMode !== 'keep') &&
    (ownerMode !== 'set' || owner) && (reviewMode !== 'set' || isDateKey(date));

  return (
    <form className="mb-3 rounded-lg border border-[#ded9cf] bg-white p-3" onSubmit={(event) => {
      event.preventDefault();
      if (!valid || pending) return;
      onSave({
        ownerUserId: ownerMode === 'keep' ? undefined : ownerMode === 'clear' ? null : owner,
        reviewDueOn: reviewMode === 'keep' ? undefined : reviewMode === 'clear' ? null : date,
      });
    }}>
      <fieldset disabled={pending} className="space-y-3">
        <legend className="font-medium">{t.bulk.title}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <div>
              <label htmlFor={ownerModeId} className="text-sm font-medium">{t.columns.owner}</label>
              <select id={ownerModeId} value={ownerMode} onChange={(event) => setOwnerMode(event.target.value as ChangeMode)}
                className="mt-1 block w-full rounded-md border border-[#ded9cf] px-2.5 py-1.5">
                {changeModes.map((mode) => <option key={mode} value={mode}>{t.bulk[mode]}</option>)}
              </select>
            </div>
            {ownerMode === 'set' && (
              <ProjectAssigneeField projectId={projectId} label={t.bulk.chooseOwner} value={owner} assigned={{ id: null }}
                onChange={setOwner} />
            )}
          </div>
          <div className="space-y-2">
            <div>
              <label htmlFor={reviewModeId} className="text-sm font-medium">{t.reviewDueOn}</label>
              <select id={reviewModeId} value={reviewMode} onChange={(event) => setReviewMode(event.target.value as ChangeMode)}
                className="mt-1 block w-full rounded-md border border-[#ded9cf] px-2.5 py-1.5">
                {changeModes.map((mode) => <option key={mode} value={mode}>{t.bulk[mode]}</option>)}
              </select>
            </div>
            {reviewMode === 'set' && (
              <label className="block text-sm font-medium">
                {t.bulk.chooseDate}
                <input type="date" required value={date} onChange={(event) => setDate(event.target.value)}
                  className="mt-1 block rounded-md border border-[#ded9cf] px-2.5 py-1.5" />
              </label>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button type="submit" disabled={!valid || count === 0}
            className="rounded-md bg-[#1e293b] px-3 py-1.5 font-medium text-white disabled:opacity-50">
            {pending ? t.saving : t.bulk.save(count)}
          </button>
          <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 hover:bg-[#eeeae4]">{t.cancel}</button>
        </div>
      </fieldset>
    </form>
  );
}
