'use client';

import { Fragment, useId, useState } from 'react';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useSecurityRequirementsT } from '@/i18n/securityRequirements';
import type { Asset, Risk } from '@/types';
import { linkableRequirements, requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { calcRiskLevel, maxRiskMeasureTitleLength, maxRiskRationaleLength, riskEditValues, riskRatings, riskStatuses, type RiskEdit, type RiskMeasureDraft } from '@/utils/riskAssessment';
import { hasRiskAcceptance } from '@/utils/riskPlanning';
import { ProjectAssigneeField } from './ProjectAssigneeField';
import { RiskDecisionEvidenceFields } from './RiskDecisionEvidenceFields';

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

export function RiskAssessmentForm({ risk, projectId, requirements, assets, onSave, onCancel }: {
  risk: Risk;
  projectId: string;
  requirements: ProductSecurityRequirement[];
  assets: Asset[];
  onSave: (expected: RiskEdit, edit: RiskEdit, newMeasure: RiskMeasureDraft | null) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useRiskAssessmentT();
  const rt = useSecurityRequirementsT();
  const statusId = useId();
  const rationaleId = useId();
  const planningId = useId();
  const measureTitleId = useId();
  const [expected] = useState(() => riskEditValues(risk));
  const [edit, setEdit] = useState(expected);
  const [saving, setSaving] = useState(false);
  const [newMeasure, setNewMeasure] = useState<RiskMeasureDraft | null>(null);
  const hasAcceptance = hasRiskAcceptance(risk);
  const assessmentChanged = edit.likelihood !== expected.likelihood || edit.impact !== expected.impact ||
    JSON.stringify(edit.residualRisk) !== JSON.stringify(expected.residualRisk);
  const dateFields = hasAcceptance ? (['acceptanceExpiresOn', 'reviewDueOn'] as const) : (['reviewDueOn'] as const);
  const scoreText = (likelihood: number, impact: number) => `${t.levels[calcRiskLevel(likelihood, impact)]} (${likelihood * impact})`;
  const canSave = newMeasure ? Boolean(newMeasure.title.trim()) : JSON.stringify(edit) !== JSON.stringify(expected);
  const availableAssets = assets.filter(({ draft }) => !draft);
  const availableIds = new Set(availableAssets.map(({ id }) => id));
  const assetOptions = [
    ...availableAssets.map(({ id, name }) => ({ id, label: name })),
    ...expected.assetIds.filter((id) => !availableIds.has(id)).map((id) => ({ id, label: `${t.treatment.missingAsset} (${id})` })),
  ];
  const linkable = linkableRequirements(requirements, expected.requirementIds);
  const knownIds = new Set(requirements.map(({ id }) => id));
  const missingIds = expected.requirementIds.filter((id) => !knownIds.has(id));
  const requirementOptions = [
    ...linkable.map(({ id, number, title, archived }) => ({
      id, label: [`${requirementCode(number)} · ${title}`, archived && rt.archived].filter(Boolean).join(' · '),
    })),
    ...missingIds.map((id) => ({ id, label: `${rt.missing} (${id})` })),
  ];
  const optionalRatings = [
    { key: 'targetRisk', heading: t.targetRisk, toggle: t.recordTargetRisk, rationale: t.targetRationale, required: false },
    { key: 'residualRisk', heading: t.residual, toggle: t.recordResidual, rationale: t.rationale, required: true },
  ] as const;

  return (
    <form className="space-y-4 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (saving || !canSave) return;
      setSaving(true);
      try {
        await onSave(expected, edit, newMeasure);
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
          <ProjectAssigneeField projectId={projectId} label={t.columns.owner} value={edit.planning.ownerUserId}
            assigned={{ id: expected.planning.ownerUserId, label: risk.owner }}
            onChange={(ownerUserId) => setEdit({ ...edit, planning: { ...edit.planning, ownerUserId } })} />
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
      <details className="rounded-md border border-[#ded9cf] bg-white px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold">
          {rt.title}{edit.requirementIds.length > 0 ? ` (${edit.requirementIds.length})` : ''}
        </summary>
        <fieldset disabled={saving} className="mt-3 space-y-2">
          <legend className="sr-only">{rt.title}</legend>
          {requirementOptions.length === 0 && <p className="text-sm text-[#6b6460]">{rt.noLinkable}</p>}
          {requirementOptions.map(({ id, label }) => (
            <label key={id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={edit.requirementIds.includes(id)}
                onChange={(event) => {
                  const requirementIds = event.target.checked
                    ? [...edit.requirementIds, id].sort()
                    : edit.requirementIds.filter((selected) => selected !== id);
                  setEdit({ ...edit, requirementIds });
                }} />
              {label}
            </label>
          ))}
        </fieldset>
      </details>
      <RiskDecisionEvidenceFields projectId={projectId}
        enabled={{ residual: edit.residualRisk !== null, acceptance: hasAcceptance && !assessmentChanged }}
        value={edit.decisionEvidence} onChange={(decisionEvidence) => setEdit({ ...edit, decisionEvidence })} disabled={saving} />
      <details className="rounded-md border border-[#ded9cf] bg-white px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold">{t.treatment.links}</summary>
        <fieldset disabled={saving} className="mt-3 space-y-2">
          <legend className="text-sm font-medium">{t.views.assets}</legend>
          {assetOptions.length === 0 && <p className="text-sm text-[#6b6460]">{t.treatment.noAssets}</p>}
          {assetOptions.map(({ id, label }) => (
            <label key={id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={edit.assetIds.includes(id)}
                onChange={(event) => {
                  const assetIds = event.target.checked ? [...edit.assetIds, id].sort() : edit.assetIds.filter((selected) => selected !== id);
                  setEdit({ ...edit, assetIds });
                }} />
              <span className="min-w-0 break-words">{label}</span>
            </label>
          ))}
          {newMeasure ? (
            <div className="mt-3 space-y-1">
              <label htmlFor={measureTitleId} className="block text-sm font-medium">{t.treatment.measureTitle}</label>
              <input id={measureTitleId} autoFocus required value={newMeasure.title} maxLength={maxRiskMeasureTitleLength}
                className={fieldClass} onChange={(event) => setNewMeasure({ ...newMeasure, title: event.target.value })} />
              <button type="button" className="py-1 text-sm text-indigo-700 hover:underline" onClick={() => setNewMeasure(null)}>
                {t.treatment.discardMeasure}
              </button>
            </div>
          ) : (
            <button type="button" className="mt-1 rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm hover:bg-[#f4f1ec]"
              onClick={() => setNewMeasure({ id: crypto.randomUUID(), title: '' })}>
              {t.treatment.addMeasure}
            </button>
          )}
        </fieldset>
      </details>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm">
          {t.cancel}
        </button>
        <button type="submit" disabled={saving || !canSave} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm text-white disabled:opacity-50">
          {saving ? t.saving : t.save}
        </button>
      </div>
    </form>
  );
}
