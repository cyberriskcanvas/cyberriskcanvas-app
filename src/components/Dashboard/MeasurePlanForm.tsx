'use client';

import { useId, useState } from 'react';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { measurePlanningRevision, measureStatuses, type MeasurePlanning, type MeasurePlanningState } from '@/utils/measurePlanning';

const freeText = '__manual__';
const fieldClass = 'mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm disabled:bg-[#f4f1ec]';

export function MeasurePlanForm({ plan, assignees, onSave, onCancel }: {
  plan: MeasurePlanningState;
  assignees: { id: string; name: string; email: string }[];
  onSave: (expected: string, planning: MeasurePlanning) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useMeasurePlanningT();
  const id = useId();
  const [expected] = useState(() => measurePlanningRevision(plan));
  const [ownerId, setOwnerId] = useState(plan.ownerUserId ?? (plan.owner ? freeText : ''));
  const [manualName, setManualName] = useState(plan.owner);
  const [dueDate, setDueDate] = useState(plan.dueDate ?? '');
  const [status, setStatus] = useState(plan.status);
  const [saving, setSaving] = useState(false);
  const former = plan.ownerUserId && !assignees.some((person) => person.id === plan.ownerUserId);
  const ambiguous = new Set(assignees.map(({ name }) => name).filter((name, index, names) => names.indexOf(name) !== index));
  const owner = ownerId === freeText ? manualName.trim() : '';
  const ownerUserId = ownerId && ownerId !== freeText ? ownerId : null;
  const changed = ownerUserId !== plan.ownerUserId || (!ownerUserId && owner !== plan.owner) ||
    (dueDate || null) !== plan.dueDate || status !== plan.status;

  return (
    <form className="space-y-3 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (!changed || saving) return;
      setSaving(true);
      try {
        await onSave(expected, { owner, ownerUserId, dueDate: dueDate || null, status });
      } finally {
        setSaving(false);
      }
    }}>
      <fieldset disabled={saving} className="grid gap-3 md:grid-cols-3">
        <div>
          <label htmlFor={`${id}-owner`} className="text-sm font-medium">{t.owner}</label>
          <select id={`${id}-owner`} value={ownerId} onChange={(event) => setOwnerId(event.target.value)} className={fieldClass}>
            <option value="">{t.unassigned}</option>
            <option value={freeText}>{t.manualOwner}</option>
            {former && <option value={plan.ownerUserId ?? ''}>{plan.owner} · {t.formerMember}</option>}
            {assignees.map((person) => <option key={person.id} value={person.id}>
              {person.name || person.email}{ambiguous.has(person.name) && person.name ? ` · ${person.email}` : ''}
            </option>)}
          </select>
          {ownerId === freeText && (
            <label className="mt-2 block text-sm font-medium">{t.manualName}
              <input required value={manualName} maxLength={200} onChange={(event) => setManualName(event.target.value)} className={fieldClass} />
            </label>
          )}
        </div>
        <label className="text-sm font-medium">{t.dueDate}
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={fieldClass} />
        </label>
        <div>
          <label htmlFor={`${id}-status`} className="text-sm font-medium">{t.status}</label>
          <select id={`${id}-status`} value={plan.riskAccepted ? 'risk-accepted' : status} disabled={plan.riskAccepted}
            onChange={(event) => setStatus(event.target.value as MeasurePlanning['status'])} className={fieldClass}>
            {measureStatuses.filter((option) => option !== 'risk-accepted' || plan.riskAccepted)
              .map((option) => <option value={option} key={option}>{t.statuses[option]}</option>)}
          </select>
        </div>
      </fieldset>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm">
          {t.cancel}
        </button>
        <button type="submit" disabled={!changed || saving} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm text-white disabled:opacity-50">
          {saving ? t.saving : t.save}
        </button>
      </div>
    </form>
  );
}
