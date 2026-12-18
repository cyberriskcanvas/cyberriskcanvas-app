'use client';

import { useState } from 'react';
import { useVerificationT } from '@/i18n/verification';
import type { SecurityTest } from '@/types';

export function MeasureTestsForm({ testIds, tests, onSave, onCancel, onOpenTests }: {
  testIds: string[];
  tests: SecurityTest[];
  onSave: (expected: string[], selected: string[]) => Promise<void>;
  onCancel: () => void;
  onOpenTests: () => void;
}) {
  const t = useVerificationT();
  const [expected] = useState(() => new Set(testIds));
  const [selected, setSelected] = useState(() => new Set(testIds));
  const [saving, setSaving] = useState(false);
  const available = tests.filter((test) => selected.has(test.id)).map((test) => test.id);
  const changed = expected.size !== available.length || available.some((id) => !expected.has(id));
  const missing = [...expected].some((id) => !tests.some((test) => test.id === id));

  return (
    <form className="space-y-3 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (saving || !changed) return;
      setSaving(true);
      try {
        await onSave([...expected], available);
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
