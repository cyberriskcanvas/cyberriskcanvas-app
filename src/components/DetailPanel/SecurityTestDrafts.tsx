'use client';

import { useState } from 'react';
import { adoptSecurityTestDraft, generateSecurityTestDrafts } from '@/actions/securityTestDrafts';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { useSecurityTestDraftT } from '@/i18n/securityTestDraft';
import { readSecurityTestDraft, testDraftLimits, type SecurityTestDraft } from '@/lib/securityTestDraft';
import type { SecurityTest } from '@/types';
import { requirementCode, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';

type Preview = Extract<Awaited<ReturnType<typeof generateSecurityTestDrafts>>, { status: 'ready' }>;
type Candidate = Omit<SecurityTestDraft, 'testSteps'> & { id: string; steps: string; saved?: boolean };
type Feedback = 'invalid' | 'stale' | 'unavailable' | 'failed' | 'invalidResponse' | 'capacity' | 'empty' | 'adopted';
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';
const field = 'mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2 py-1.5 text-sm disabled:bg-[#f4f1ec]';

export function SecurityTestDrafts({ diagramId, componentId, versionId, requirements, onSaved }: {
  diagramId: string; componentId: string; versionId: string; requirements: ProductSecurityRequirement[];
  onSaved: (tests: SecurityTest[], id: string) => void;
}) {
  const { t, lang } = useSecurityTestDraftT();
  const config = useAiAvailability();
  const [requirementId, setRequirementId] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState(0);
  const [pending, setPending] = useState<'generating' | 'saving'>();
  const [feedback, setFeedback] = useState<Feedback>();
  const target = { diagramId, componentId, versionId, requirementId };
  const draft = candidates[selected];

  function clearDrafts() {
    setPreview(undefined);
    setCandidates([]);
    setSelected(0);
    setFeedback(undefined);
  }

  async function generate() {
    clearDrafts();
    setPending('generating');
    try {
      const result = await generateSecurityTestDrafts(target, lang);
      if (result.status !== 'ready') { setFeedback(result.status); return; }
      if (!result.drafts.length) { setFeedback('empty'); return; }
      setPreview(result);
      setCandidates(result.drafts.map(({ testSteps, ...fields }) => ({
        ...fields, id: crypto.randomUUID(), steps: testSteps.join('\n'),
      })));
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  function change(field: 'title' | 'precondition' | 'steps' | 'expectedResult', value: string) {
    setCandidates((current) => current.map((entry, index) => index === selected ? { ...entry, [field]: value } : entry));
  }

  const validated = draft ? readSecurityTestDraft({
    ...draft, testSteps: draft.steps.split('\n').map((step) => step.trim()).filter(Boolean),
  }) : null;

  async function adopt() {
    if (!preview || !draft || !validated || pending || draft.saved || feedback === 'stale') return;
    setPending('saving');
    setFeedback(undefined);
    try {
      const result = await adoptSecurityTestDraft(target, draft.id, preview.basis, validated);
      if (result.status !== 'saved') { setFeedback(result.status); return; }
      setCandidates((current) => current.map((entry) => entry.id === draft.id ? { ...entry, saved: true } : entry));
      setFeedback('adopted');
      onSaved(result.tests, draft.id);
    } catch { setFeedback('failed'); }
    finally { setPending(undefined); }
  }

  return <section className="space-y-2 rounded-md border border-[#e5e1d8] bg-[#faf9f7] p-3">
    <AiModelInfo config={config} context={t.context} light />
    <label className="block text-xs font-medium">{t.requirement}
      <select aria-label={t.requirement} value={requirementId} disabled={!!pending} className={field}
        onChange={(event) => { setRequirementId(event.target.value); clearDrafts(); }}>
        <option value="">{t.selectRequirement}</option>
        {requirements.map(({ id, number, title }) => <option key={id} value={id}>{requirementCode(number)} · {title}</option>)}
      </select>
    </label>
    <button type="button" className={button} disabled={!config || !requirementId || !!pending} onClick={() => void generate()}>
      {pending === 'generating' ? t.generating : t.generate}
    </button>
    {feedback && <p role={feedback === 'adopted' || feedback === 'empty' ? 'status' : 'alert'} className="text-xs">{t[feedback]}</p>}
    {preview && draft && <div className="space-y-2">
      <details className="break-words text-xs">
        <summary className="cursor-pointer font-medium">{t.snapshot}</summary>
        <p className="font-medium">{preview.facts.requirement.title}</p>
        <p className="whitespace-pre-wrap">{preview.facts.requirement.acceptanceCriteria}</p>
        {preview.facts.requirement.verificationMethod && <p className="whitespace-pre-wrap">{preview.facts.requirement.verificationMethod}</p>}
      </details>
      {candidates.length > 1 && <label className="block text-xs font-medium">{t.candidate}
        <select aria-label={t.candidate} className={field} disabled={!!pending} value={selected}
          onChange={(event) => setSelected(Number(event.target.value))}>
          {candidates.map((entry, index) => <option key={entry.id} value={index}>{entry.title || t.candidate}</option>)}
        </select>
      </label>}
      <fieldset disabled={!!pending || draft.saved || feedback === 'stale'} className="space-y-2">
        <label className="block text-xs font-medium">{t.testTitle}
          <input className={field} maxLength={testDraftLimits.title} value={draft.title} onChange={(event) => change('title', event.target.value)} />
        </label>
        <label className="block text-xs font-medium">{t.precondition}
          <textarea aria-label={t.precondition} className={field} rows={2} maxLength={testDraftLimits.precondition} value={draft.precondition}
            onChange={(event) => change('precondition', event.target.value)} />
        </label>
        <label className="block text-xs font-medium">{t.steps}
          <textarea aria-label={t.steps} className={field} rows={4} maxLength={testDraftLimits.steps * (testDraftLimits.step + 1)}
            value={draft.steps} onChange={(event) => change('steps', event.target.value)} />
        </label>
        <label className="block text-xs font-medium">{t.expectedResult}
          <textarea aria-label={t.expectedResult} className={field} rows={2} maxLength={testDraftLimits.expectedResult} value={draft.expectedResult}
            onChange={(event) => change('expectedResult', event.target.value)} />
        </label>
        {!validated && !draft.saved && feedback !== 'stale' && <p className="text-xs text-amber-900">{t.invalid}</p>}
        <button type="button" className={button} disabled={!validated} onClick={() => void adopt()}>{t.adopt}</button>
      </fieldset>
    </div>}
  </section>;
}
