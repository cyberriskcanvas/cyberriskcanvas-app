'use client';

import { useId, useState } from 'react';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import type { Risk } from '@/types';
import { calcRiskLevel, maxResidualRationaleLength, riskEditValues, riskRatings, riskStatuses, type RiskEdit } from '@/utils/riskAssessment';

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

export function RiskAssessmentForm({ risk, onSave, onCancel }: {
  risk: Risk;
  onSave: (expected: RiskEdit, edit: RiskEdit) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useRiskAssessmentT();
  const statusId = useId();
  const [expected] = useState(() => riskEditValues(risk));
  const [edit, setEdit] = useState(expected);
  const [saving, setSaving] = useState(false);
  const { residualRisk } = edit;
  const scoreText = (likelihood: number, impact: number) => `${t.levels[calcRiskLevel(likelihood, impact)]} (${likelihood * impact})`;
  const hasChanges = JSON.stringify(edit) !== JSON.stringify(expected);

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
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={residualRisk !== null} onChange={(event) => setEdit({
            ...edit,
            residualRisk: event.target.checked
              ? expected.residualRisk ?? { likelihood: edit.likelihood, impact: edit.impact, rationale: '' }
              : null,
          })} />
          {t.recordResidual}
        </label>
        {residualRisk && (
          <fieldset className="space-y-2 border-l-2 border-[#ded9cf] pl-3">
            <legend className="sr-only">{t.residual}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <RatingField label={t.likelihood} value={residualRisk.likelihood} onChange={(likelihood) => setEdit({ ...edit, residualRisk: { ...residualRisk, likelihood } })} />
              <RatingField label={t.impact} value={residualRisk.impact} onChange={(impact) => setEdit({ ...edit, residualRisk: { ...residualRisk, impact } })} />
            </div>
            <p className="text-sm text-[#3d3a36]" aria-live="polite">{scoreText(residualRisk.likelihood, residualRisk.impact)}</p>
            <label className="block text-sm font-medium">
              {t.rationale}
              <textarea value={residualRisk.rationale} onChange={(event) => setEdit({
                ...edit, residualRisk: { ...residualRisk, rationale: event.target.value },
              })} className={fieldClass} rows={2} maxLength={maxResidualRationaleLength} required />
            </label>
          </fieldset>
        )}
      </fieldset>
      {risk.acceptedBy && <p className="text-xs text-[#6b6460]">{t.acceptanceReset}</p>}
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
