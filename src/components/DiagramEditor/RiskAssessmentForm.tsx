'use client';

import { Fragment, useEffect, useId, useState } from 'react';
import { getRiskAssignees } from '@/actions/riskAssessment';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import type { Risk } from '@/types';
import { calcRiskLevel, maxRiskRationaleLength, riskEditValues, riskRatings, riskStatuses, type RiskEdit } from '@/utils/riskAssessment';
import { hasRiskAcceptance } from '@/utils/riskPlanning';

const fieldClass = 'mt-1 w-full rounded-md border border-[#ded9cf] bg-white px-2 py-1.5 text-sm';

function RatingField({ label, value, onChange }: { label: string; value: Risk['likelihood']; onChange: (value: Risk['likelihood']) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <select id={id} className={fieldClass} value={value} onChange={(event) => onChange(Number(event.target.value) as Risk['likelihood'])}>
        {riskRatings.map((rating) => <option key={rating} value={rating}>{rating}</option>)}
      </select>
    </div>
  );
}

export function RiskAssessmentForm({ risk, projectId, onSave, onCancel }: {
  risk: Risk;
  projectId: string;
  onSave: (expected: RiskEdit, edit: RiskEdit) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useRiskAssessmentT();
  const statusId = useId();
  const rationaleId = useId();
  const planningId = useId();
  const [expected] = useState(() => riskEditValues(risk));
  const [edit, setEdit] = useState(expected);
  const [saving, setSaving] = useState(false);
  const [assignees, setAssignees] = useState<Awaited<ReturnType<typeof getRiskAssignees>> | 'failed' | null>(null);
  useEffect(() => {
    let active = true;
    getRiskAssignees(projectId).then(
      (members) => { if (active) setAssignees(members); },
      () => { if (active) setAssignees('failed'); },
    );
    return () => { active = false; };
  }, [projectId]);
  const hasAcceptance = hasRiskAcceptance(risk);
  const dateFields = hasAcceptance ? (['acceptanceExpiresOn', 'reviewDueOn'] as const) : (['reviewDueOn'] as const);
  const existingOwner = expected.planning.ownerUserId;
  const members = Array.isArray(assignees) ? assignees : [];
  const scoreText = (likelihood: number, impact: number) => `${t.levels[calcRiskLevel(likelihood, impact)]} (${likelihood * impact})`;
  const hasChanges = JSON.stringify(edit) !== JSON.stringify(expected);
  const optionalRatings = [
    { key: 'targetRisk', heading: t.targetRisk, toggle: t.recordTargetRisk, rationale: t.targetRationale, required: false },
    { key: 'residualRisk', heading: t.residual, toggle: t.recordResidual, rationale: t.rationale, required: true },
  ] as const;

  return (
    <form className="space-y-4 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (saving || !hasChanges) return;
      setSaving(true);
      try {
        await onSave(expected, edit);
      } finally {
        setSaving(false);
      }
    }}>
      <fieldset disabled={saving} className="space-y-4">
        <legend className="mb-2 text-sm font-semibold">{t.original}</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <RatingField label={t.likelihood} value={edit.likelihood} onChange={(likelihood) => setEdit({ ...edit, likelihood })} />
          <RatingField label={t.impact} value={edit.impact} onChange={(impact) => setEdit({ ...edit, impact })} />
          <div>
            <label htmlFor={statusId} className="text-sm font-medium">{t.columns.status}</label>
            <select id={statusId} className={fieldClass} value={edit.status} onChange={(event) => setEdit({ ...edit, status: event.target.value as Risk['status'] })}>
              {riskStatuses.map((status) => <option key={status} value={status}>{t.status[status]}</option>)}
            </select>
          </div>
        </div>
        <p className="text-sm text-[#3d3a36]" aria-live="polite">{scoreText(edit.likelihood, edit.impact)}</p>
        {optionalRatings.map(({ key, heading, toggle, rationale, required }) => {
          const rating = edit[key];
          const fieldId = `${rationaleId}-${key}`;
          return (
            <Fragment key={key}>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={rating !== null} onChange={(event) => setEdit({
                  ...edit,
                  [key]: event.target.checked
                    ? expected[key] ?? { likelihood: edit.likelihood, impact: edit.impact, rationale: '' }
                    : null,
                })} />
                {toggle}
              </label>
              {rating && (
                <fieldset className="space-y-2 border-l-2 border-[#ded9cf] pl-3">
                  <legend className="sr-only">{heading}</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <RatingField label={t.likelihood} value={rating.likelihood} onChange={(likelihood) => setEdit({ ...edit, [key]: { ...rating, likelihood } })} />
                    <RatingField label={t.impact} value={rating.impact} onChange={(impact) => setEdit({ ...edit, [key]: { ...rating, impact } })} />
                  </div>
                  <p className="text-sm text-[#3d3a36]" aria-live="polite">{scoreText(rating.likelihood, rating.impact)}</p>
                  <div>
                    <label htmlFor={fieldId} className="block text-sm font-medium">{rationale}</label>
                    <textarea id={fieldId} value={rating.rationale} onChange={(event) => setEdit({
                      ...edit, [key]: { ...rating, rationale: event.target.value },
                    })} className={fieldClass} rows={2} maxLength={maxRiskRationaleLength} required={required} />
                  </div>
                </fieldset>
              )}
            </Fragment>
          );
        })}
      </fieldset>
      <fieldset disabled={saving} className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{t.planning}</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${planningId}-owner`} className="text-sm font-medium">{t.columns.owner}</label>
            <select id={`${planningId}-owner`} className={fieldClass} value={edit.planning.ownerUserId ?? ''}
              disabled={!Array.isArray(assignees)} onChange={(event) => setEdit({
                ...edit, planning: { ...edit.planning, ownerUserId: event.target.value || null },
              })}>
              <option value="">{t.filters.unassigned}</option>
              {existingOwner && !members.some((member) => member.id === existingOwner) &&
                <option value={existingOwner}>{risk.owner || existingOwner}</option>}
              {members.map((member) => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}
            </select>
            {!Array.isArray(assignees) && <p role="status" className="mt-1 text-xs text-[#6b6460]">
              {assignees === 'failed' ? t.assigneesFailed : t.assigneesLoading}
            </p>}
          </div>
          {dateFields.map((field) => (
            <div key={field}>
              <label htmlFor={`${planningId}-${field}`} className="text-sm font-medium">{t[field]}</label>
              <input id={`${planningId}-${field}`} type="date" className={fieldClass} value={edit.planning[field] ?? ''}
                onChange={(event) => setEdit({ ...edit, planning: { ...edit.planning, [field]: event.target.value || null } })} />
            </div>
          ))}
        </div>
        {hasAcceptance && <p className="text-xs text-[#6b6460]">{t.acceptanceReset}</p>}
      </fieldset>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm">
          {t.cancel}
        </button>
        <button type="submit" disabled={saving || !hasChanges} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm text-white disabled:opacity-50">
          {saving ? t.saving : t.save}
        </button>
      </div>
    </form>
  );
}
