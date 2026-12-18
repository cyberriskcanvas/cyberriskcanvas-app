'use client';

import { useState } from 'react';
import { useVerificationT } from '@/i18n/verification';
import { useSecurityRequirementsT } from '@/i18n/securityRequirements';
import type { SecurityTest } from '@/types';
import { requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';

export type MeasureLinks = { testIds: string[]; requirementIds: string[] };

export function MeasureLinksForm({ testIds, tests, requirementIds, requirements, onSave, onCancel, onOpenTests }: {
  testIds: string[];
  tests: SecurityTest[];
  requirementIds: string[];
  requirements: ProductSecurityRequirement[];
  onSave: (expected: MeasureLinks, selected: MeasureLinks) => Promise<void>;
  onCancel: () => void;
  onOpenTests: () => void;
}) {
  const t = useVerificationT();
  const rt = useSecurityRequirementsT();
  const [expected] = useState(() => new Set(testIds));
  const [selected, setSelected] = useState(() => new Set(testIds));
  const [expectedRequirements] = useState(() => new Set(requirementIds));
  const [selectedRequirements, setSelectedRequirements] = useState(() => new Set(requirementIds));
  const [saving, setSaving] = useState(false);
  const available = tests.filter((test) => selected.has(test.id)).map((test) => test.id);
  const linkable = requirements.filter((requirement) => !requirement.archived || expectedRequirements.has(requirement.id));
  const availableRequirements = linkable.filter((requirement) => selectedRequirements.has(requirement.id)).map((requirement) => requirement.id);
  const changed = expected.size !== available.length || available.some((id) => !expected.has(id)) ||
    expectedRequirements.size !== availableRequirements.length || availableRequirements.some((id) => !expectedRequirements.has(id));
  const missing = [...expected].some((id) => !tests.some((test) => test.id === id));
  const missingRequirements = [...expectedRequirements].some((id) => !requirements.some((requirement) => requirement.id === id));

  return (
    <form className="space-y-3 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (saving || !changed) return;
      setSaving(true);
      try {
        await onSave(
          { testIds: [...expected], requirementIds: [...expectedRequirements] },
          { testIds: available, requirementIds: availableRequirements },
        );
      } finally {
        setSaving(false);
      }
    }}>
      <fieldset disabled={saving} className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{t.tests}</legend>
        {tests.length === 0 && <p className="text-sm text-[#6b6460]">{t.noTests}</p>}
        {tests.map((test) => (
          <label key={test.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={selected.has(test.id)}
              onChange={(event) => setSelected((previous) => {
                const next = new Set(previous);
                if (event.target.checked) next.add(test.id);
                else next.delete(test.id);
                return next;
              })}
            />
            <span>{test.title}{test.requirementId && <> · {test.requirementId}</>}</span>
          </label>
        ))}
        {missing && <p className="text-sm text-amber-800">{t.removeMissing}</p>}
      </fieldset>
      <fieldset disabled={saving} className="space-y-2 border-t border-[#e5e1d8] pt-2">
        <legend className="mb-1 text-sm font-semibold">{rt.title}</legend>
        {linkable.length === 0 && <p className="text-sm text-[#6b6460]">{t.noRequirements}</p>}
        {linkable.map((requirement) => (
          <label key={requirement.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={selectedRequirements.has(requirement.id)}
              onChange={(event) => {
                const next = new Set(selectedRequirements);
                if (event.target.checked) next.add(requirement.id);
                else next.delete(requirement.id);
                setSelectedRequirements(next);
              }}
            />
            <span>
              {requirementCode(requirement.number)} · {requirement.title}
              {requirement.archived && <> · {rt.archived}</>}
            </span>
          </label>
        ))}
        {missingRequirements && <p className="text-sm text-amber-800">{t.removeMissingRequirements}</p>}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onOpenTests} disabled={saving} className="mr-auto px-2 py-1.5 text-sm underline">
          {t.openTests}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm">
          {t.cancel}
        </button>
        <button type="submit" disabled={saving || !changed} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm text-white disabled:opacity-50">
          {saving ? t.saving : t.save}
        </button>
      </div>
    </form>
  );
}
