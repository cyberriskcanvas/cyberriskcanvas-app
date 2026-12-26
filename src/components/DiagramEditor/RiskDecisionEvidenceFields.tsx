'use client';

import { useState } from 'react';
import { listRiskEvidenceFiles } from '@/actions/riskDecisionEvidence';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import type { RiskDecisionEvidence } from '@/utils/riskDecisionEvidence';

type Files = Awaited<ReturnType<typeof listRiskEvidenceFiles>>;
const decisions = ['residual', 'acceptance'] as const;

export function RiskDecisionEvidenceFields({ projectId, enabled, value, onChange, disabled }: {
  projectId: string;
  enabled: Record<keyof RiskDecisionEvidence, boolean>;
  value: RiskDecisionEvidence;
  onChange: (value: RiskDecisionEvidence) => void;
  disabled: boolean;
}) {
  const t = useRiskAssessmentT().decisionEvidence;
  const [files, setFiles] = useState<Files | 'loading' | 'failed' | null>(null);
  const [query, setQuery] = useState('');
  const active = decisions.filter((decision) => enabled[decision]);
  if (!active.length) return null;

  async function load() {
    setFiles('loading');
    try {
      setFiles(await listRiskEvidenceFiles(projectId));
    } catch {
      setFiles('failed');
    }
  }

  const catalogue = Array.isArray(files) ? files : [];
  const byId = new Map(catalogue.map((file) => [file.id, file]));
  const term = query.trim().toLocaleLowerCase();
  const matches = catalogue.filter(({ name, diagramName }) => `${name} ${diagramName}`.toLocaleLowerCase().includes(term));

  return (
    <details className="rounded-md border border-[#ded9cf] bg-white px-3 py-2" onToggle={(event) => {
      if (event.currentTarget.open && files === null) void load();
    }}>
      <summary className="cursor-pointer text-sm font-semibold">{t.title}</summary>
      {(files === null || files === 'loading') && <p role="status" className="mt-2 text-sm text-[#6b6460]">{t.loading}</p>}
      {files === 'failed' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-red-700">{t.failed}</p>
          <button type="button" className="text-indigo-700 hover:underline" onClick={load}>{t.retry}</button>
        </div>
      )}
      {Array.isArray(files) && (
        <>
          {files.length > 6 && (
            <label className="mt-2 block text-sm">
              {t.search}
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                className="mt-1 block w-full rounded-md border border-[#ded9cf] px-2 py-1.5 sm:max-w-xs" />
            </label>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {active.map((decision) => {
              const selected = new Set(value[decision]);
              const ids = [...new Set([...selected, ...matches.map(({ id }) => id)])];
              return (
                <fieldset key={decision} disabled={disabled} className="min-w-0 rounded-md border border-[#ded9cf] px-3 py-2">
                  <legend className="px-1 text-sm font-medium">{t[decision]}</legend>
                  {ids.length > 0 ? (
                    <ul className="max-h-44 space-y-2 overflow-auto text-sm">
                      {ids.map((id) => {
                        const file = byId.get(id);
                        return (
                          <li key={id}>
                            <label className="flex items-start gap-2">
                              <input className="mt-1" type="checkbox" checked={selected.has(id)} onChange={(event) => {
                                const next = event.target.checked && file ? [...selected, id].sort() : [...selected].filter((value) => value !== id);
                                onChange({ ...value, [decision]: next });
                              }} />
                              <span className="min-w-0 break-words">{file ? `${file.name} · ${file.diagramName}` : `${t.unavailable} (${id})`}</span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="text-sm text-[#6b6460]">{files.length ? t.noMatches : t.emptyCatalogue}</p>}
                </fieldset>
              );
            })}
          </div>
        </>
      )}
    </details>
  );
}
