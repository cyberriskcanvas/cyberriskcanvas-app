'use client';

import { useId, useState } from 'react';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { isDateKey, measurePlanningRevision, measureStatuses, sameMeasureDeputy, type MeasurePlanning, type MeasurePlanningState } from '@/utils/measurePlanning';

const freeText = '__manual__';
const fieldClass = 'mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm disabled:bg-[#f4f1ec]';
const noDeputy = { userId: '', name: '', startsOn: '', endsOn: '' };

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
  const [coverage, setCoverage] = useState(plan.deputy ?? noDeputy);
  const [saving, setSaving] = useState(false);
  const former = plan.ownerUserId && !assignees.some((person) => person.id === plan.ownerUserId);
  const ambiguous = new Set(assignees.map(({ name }) => name).filter((name, index, names) => names.indexOf(name) !== index));
  const owner = ownerId === freeText ? manualName.trim() : '';
  const ownerUserId = ownerId && ownerId !== freeText ? ownerId : null;
  const deputies = ownerUserId ? assignees.filter((person) => person.id !== ownerUserId) : [];
  const deputy = coverage.userId ? coverage : null;
  const validCoverage = !deputy || (isDateKey(deputy.startsOn) && isDateKey(deputy.endsOn) && deputy.startsOn <= deputy.endsOn);
  const formerDeputy = deputy && !deputies.some(({ id }) => id === deputy.userId);
  const changed = ownerUserId !== plan.ownerUserId || (!ownerUserId && owner !== plan.owner) ||
    (dueDate || null) !== plan.dueDate || status !== plan.status || !sameMeasureDeputy(deputy, plan.deputy);

  return (
    <form className="space-y-3 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (!changed || !validCoverage || saving) return;
      setSaving(true);
      try {
        await onSave(expected, { owner, ownerUserId, deputy, dueDate: dueDate || null, status });
      } finally {
        setSaving(false);
      }
    }}>
      <fieldset disabled={saving} className="grid gap-3 md:grid-cols-3">
        <div>
          <label htmlFor={`${id}-owner`} className="text-sm font-medium">{t.owner}</label>
          <select id={`${id}-owner`} value={ownerId} onChange={(event) => {
            const nextOwner = event.target.value;
            setOwnerId(nextOwner);
            setCoverage(nextOwner === plan.ownerUserId ? plan.deputy ?? noDeputy : noDeputy);
          }} className={fieldClass}>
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
      {ownerUserId && (deputies.length > 0 || deputy) && (
        <details open={plan.deputy ? true : undefined} className="rounded-md border border-[#ded9cf] px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">{t.deputy}</summary>
          <fieldset disabled={saving} className="mt-2 grid gap-3 md:grid-cols-3">
            <label className="min-w-0 text-sm font-medium">{t.deputy}
              <select value={coverage.userId} className={fieldClass} onChange={(event) => {
                const person = deputies.find(({ id }) => id === event.target.value);
                setCoverage(person ? { ...coverage, userId: person.id, name: (person.name.trim() || person.email).slice(0, 200) } : noDeputy);
              }}>
                <option value="">{t.coverage.none}</option>
                {formerDeputy && <option value={deputy.userId}>{deputy.name} · {t.formerMember}</option>}
                {deputies.map((person) => <option key={person.id} value={person.id}>
                  {person.name || person.email}{ambiguous.has(person.name) && person.name ? ` · ${person.email}` : ''}
                </option>)}
              </select>
            </label>
            {deputy && <>
              <label className="text-sm font-medium">{t.coverage.startsOn}
                <input type="date" value={coverage.startsOn} className={fieldClass} onChange={(event) => setCoverage({ ...coverage, startsOn: event.target.value })} />
              </label>
              <label className="text-sm font-medium">{t.coverage.endsOn}
                <input type="date" value={coverage.endsOn} min={coverage.startsOn || undefined} className={fieldClass}
                  onChange={(event) => setCoverage({ ...coverage, endsOn: event.target.value })} />
              </label>
            </>}
          </fieldset>
          {deputy && !validCoverage && <p className="mt-2 text-xs text-[#6b6460]">{t.coverage.invalidDates}</p>}
        </details>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm">
          {t.cancel}
        </button>
        <button type="submit" disabled={!changed || !validCoverage || saving} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm text-white disabled:opacity-50">
          {saving ? t.saving : t.save}
        </button>
      </div>
    </form>
  );
}
