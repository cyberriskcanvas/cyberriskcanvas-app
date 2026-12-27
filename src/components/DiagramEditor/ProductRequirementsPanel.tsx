'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { Pencil, Plus } from 'lucide-react';
import { getRequirementVerification, saveProductSecurityRequirement } from '@/actions/productSecurityRequirements';
import { useSecurityRequirementsT } from '@/i18n/securityRequirements';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import type { FlatMeasure, FlatRisk } from '@/utils/aggregateDiagram';
import {
  readRequirementImplementationStatus, requirementCode, requirementImplementationStatuses, requirementLimits,
  risksByRequirement, type ProductSecurityRequirement, type SecurityRequirementDraft,
} from '@/utils/productSecurityRequirements';
import { riskAssessmentHref } from '@/utils/riskAssessment';
import type { RequirementRiskReference } from '@/utils/requirementRiskReferences';
import { cn } from '@/utils/cn';
import { ProjectAssigneeField } from './ProjectAssigneeField';
import { RequirementVerificationLinks } from './RequirementVerificationLinks';
import { RequirementAiReview } from './RequirementAiReview';
import { useRequirementAiReviewT } from '@/i18n/requirementAiReview';
import { useEvidenceSuggestionsT } from '@/i18n/evidenceSuggestions';
import { EvidenceSuggestions, type SuggestedEvidenceFile } from './EvidenceSuggestions';

const blank: SecurityRequirementDraft = {
  title: '', rationale: '', acceptanceCriteria: '', references: '', archived: false,
  ownerUserId: null, verificationMethod: '', implementationStatus: 'open',
};
const fieldClass = 'mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';
const buttonClass = 'inline-flex items-center gap-1.5 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50';

export function ProductRequirementsPanel({
  projectId, diagramId, diagramName, versionId, workingVersionId, requirements, measures, risks, query, onChange, onOpenRisk,
}: {
  projectId: string;
  diagramId: string;
  diagramName: string;
  versionId: string | null;
  workingVersionId: string | null;
  requirements: ProductSecurityRequirement[];
  measures: FlatMeasure[];
  risks: FlatRisk[];
  query: string;
  onChange: (requirements: ProductSecurityRequirement[]) => void;
  onOpenRisk: (risk: RequirementRiskReference) => void;
}) {
  const t = useSecurityRequirementsT();
  const library = useComponentLibraryT();
  const { t: reviewT } = useRequirementAiReviewT();
  const { t: evidenceT } = useEvidenceSuggestionsT();
  const methodId = useId();
  const statusId = useId();
  const [form, setForm] = useState<{
    existing: ProductSecurityRequirement | null; draft: SecurityRequirementDraft; suggestedFiles: SuggestedEvidenceFile[];
  } | null>(null);
  const [showEvidenceSuggestions, setShowEvidenceSuggestions] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [archiveId, setArchiveId] = useState('');
  const [openReview, setOpenReview] = useState<{ requirementId: string; versionId: string }>();
  const [versions, setVersions] = useState<Awaited<ReturnType<typeof getRequirementVerification>>['versions']>([]);
  const [verification, setVerification] = useState<{
    id: string;
    result: Awaited<ReturnType<typeof getRequirementVerification>> | null;
  } | null>(null);
  const selectedId = archiveId || workingVersionId;
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    getRequirementVerification(projectId, selectedId).then(
      (result) => {
        if (!active) return;
        setVersions(result.versions);
        setVerification({ id: selectedId, result });
        if (result.catalogue && !result.catalogue.frozen) onChange(result.catalogue.requirements);
      },
      () => { if (active) setVerification({ id: selectedId, result: null }); },
    );
    return () => { active = false; };
  }, [projectId, selectedId, onChange]);
  const result = verification?.id === selectedId ? verification.result : null;
  const catalogue = result?.catalogue;
  const archived = !!archiveId || !!catalogue?.frozen;
  const editable = !!versionId && !archived;
  const displayedRequirements = archived ? catalogue?.requirements ?? [] : requirements;
  const localRisks: RequirementRiskReference[] = risks.flatMap((risk) => risk.securityRequirementIds?.length ? [{
    diagramId, diagramName, componentId: risk.componentId, componentLabel: risk.componentLabel,
    riskId: risk.id, riskLabel: risk.threatName ?? risk.id, securityRequirementIds: risk.securityRequirementIds,
  }] : []);
  const riskReferences = archived ? catalogue?.risks ?? [] : [
    ...localRisks,
    // Keep edits from the open diagram visible while the product data is loading or being refreshed.
    ...(catalogue?.risks.filter((risk) => risk.diagramId !== diagramId) ?? []),
  ];
  const linkedRisksByRequirement = risksByRequirement([...riskReferences].sort((a, b) =>
    a.diagramName.localeCompare(b.diagramName) || a.componentLabel.localeCompare(b.componentLabel) || a.riskLabel.localeCompare(b.riskLabel)));
  const visible = displayedRequirements.filter((requirement) => [requirementCode(requirement.number), requirement.title,
    requirement.rationale, requirement.acceptanceCriteria, requirement.references, requirement.owner, requirement.verificationMethod,
    t.implementationStatuses[requirement.implementationStatus],
  ].some((value) => value.toLocaleLowerCase().includes(query)));

  function open(existing: ProductSecurityRequirement | null) {
    setFeedback(null);
    setShowEvidenceSuggestions(false);
    setForm({ existing, draft: existing ?? blank, suggestedFiles: [] });
  }

  async function save() {
    if (!versionId || !editable || !form || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const { existing, draft } = form;
      const result = await saveProductSecurityRequirement({
        projectId, versionId, draft, expected: existing ? { id: existing.id, revision: existing.revision } : null,
      });
      if ('requirements' in result) onChange(result.requirements);
      if (result.status === 'links-changed') {
        setShowEvidenceSuggestions(false);
        setForm((current) => current && ({ ...current, suggestedFiles: [] }));
        const refreshed = await getRequirementVerification(projectId, versionId).catch(() => null);
        if (refreshed) setVerification({ id: versionId, result: refreshed });
      } else if (result.status !== 'invalid' && result.status !== 'invalid-assignee') setForm(null);
      setFeedback({ text: t[result.status], error: result.status !== 'saved' });
    } catch {
      setFeedback({ text: t.failed, error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {editable && <button type="button" disabled={form !== null} onClick={() => open(null)} className={buttonClass}>
          <Plus size={16} /> {t.new}
        </button>}
        {versions.some(({ status }) => status === 'frozen') && (
          <select aria-label={t.registerVersion} value={archiveId} disabled={form !== null} className={buttonClass}
            onChange={(event) => { setArchiveId(event.target.value); setFeedback(null); }}>
            <option value="">{t.workingVersion}</option>
            {versions.filter(({ status }) => status === 'frozen').map(({ id, number, label }) => (
              <option key={id} value={id}>v{number}{label ? ` · ${label}` : ''}</option>
            ))}
          </select>
        )}
      </div>
      {selectedId && !catalogue && (
        <p role="status" className="text-sm text-[#6b6460]">
          {verification?.id === selectedId ? t.verificationLoadFailed : t.loadingVerification}
        </p>
      )}
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={cn('text-sm', feedback.error ? 'text-red-700' : 'text-green-800')}>
        {feedback.text}
      </p>}
      {form && editable && (
        <form className="rounded-lg border border-[#e5e1d8] bg-white p-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={saving} className="space-y-3">
            <legend className="mb-2 text-sm font-semibold">
              {form.existing ? `${t.edit} · ${requirementCode(form.existing.number)}` : t.new}
            </legend>
            <label className="block text-sm font-medium">{t.name}
              <input required value={form.draft.title} maxLength={requirementLimits.title} className={fieldClass}
                onChange={(event) => setForm({ ...form, draft: { ...form.draft, title: event.target.value } })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">{t.rationale}
                <textarea rows={3} value={form.draft.rationale} maxLength={requirementLimits.rationale} className={fieldClass}
                  onChange={(event) => setForm({ ...form, draft: { ...form.draft, rationale: event.target.value } })} />
              </label>
              <label className="block text-sm font-medium">{t.criteria}
                <textarea required rows={3} value={form.draft.acceptanceCriteria} maxLength={requirementLimits.acceptanceCriteria} className={fieldClass}
                  onChange={(event) => setForm({ ...form, draft: { ...form.draft, acceptanceCriteria: event.target.value } })} />
              </label>
            </div>
            <label className="block text-sm font-medium">{t.references}
              <input value={form.draft.references} maxLength={requirementLimits.references} placeholder={t.referenceExample} className={fieldClass}
                onChange={(event) => setForm({ ...form, draft: { ...form.draft, references: event.target.value } })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <ProjectAssigneeField projectId={projectId} label={t.owner} value={form.draft.ownerUserId}
                assigned={{ id: form.existing?.ownerUserId ?? null, label: form.existing?.owner }}
                onChange={(ownerUserId) => setForm((current) => current && ({ ...current, draft: { ...current.draft, ownerUserId } }))} />
              <div>
                <label htmlFor={statusId} className="text-sm font-medium">{t.implementationStatus}</label>
                <select id={statusId} value={form.draft.implementationStatus} className={fieldClass} onChange={(event) => {
                  const implementationStatus = readRequirementImplementationStatus(event.target.value);
                  if (implementationStatus) setForm({ ...form, draft: { ...form.draft, implementationStatus } });
                }}>
                  {requirementImplementationStatuses.map((status) => <option key={status} value={status}>{t.implementationStatuses[status]}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor={methodId} className="text-sm font-medium">{t.verificationMethod}</label>
              <textarea id={methodId} rows={2} value={form.draft.verificationMethod} maxLength={requirementLimits.verificationMethod}
                placeholder={t.verificationExample} className={fieldClass}
                onChange={(event) => setForm({ ...form, draft: { ...form.draft, verificationMethod: event.target.value } })} />
            </div>
            {catalogue && <RequirementVerificationLinks links={form.draft}
              catalogue={{ ...catalogue, evidence: [...catalogue.evidence,
                ...form.suggestedFiles.filter((file) => !catalogue.evidence.some(({ id }) => id === file.id))] }} projectId={projectId}
              onChange={(links) => setForm((current) => current && ({ ...current, draft: { ...current.draft, ...links } }))} />}
            {form.existing && !form.existing.archived && !form.draft.archived && versionId && <div className="rounded-md border border-[#e5e1d8] bg-[#faf9f7] p-2.5">
              <button type="button" aria-expanded={showEvidenceSuggestions} className="w-full text-left text-sm font-semibold text-indigo-800"
                onClick={() => setShowEvidenceSuggestions(!showEvidenceSuggestions)}>{evidenceT.title}</button>
              {showEvidenceSuggestions && <EvidenceSuggestions
                target={{ projectId, versionId, requirementId: form.existing.id, revision: form.existing.revision }}
                linkedIds={form.draft.evidenceIds ?? []} onSelect={(file) => setForm((current) => {
                  if (!current || current.draft.evidenceIds?.includes(file.id)) return current;
                  return { ...current, draft: { ...current.draft, evidenceIds: [...(current.draft.evidenceIds ?? []), file.id] },
                    suggestedFiles: [...current.suggestedFiles.filter(({ id }) => id !== file.id), file] };
                })} />}
            </div>}

            {form.existing && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.draft.archived}
                onChange={(event) => setForm({ ...form, draft: { ...form.draft, archived: event.target.checked } })} />
              {t.archive}
            </label>}
          </fieldset>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => setForm(null)} className={buttonClass}>{t.cancel}</button>
            <button type="submit" disabled={saving} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm text-white disabled:opacity-50">
              {saving ? t.saving : t.save}
            </button>
          </div>
        </form>
      )}
      {visible.length === 0 && (!archived || catalogue) && (
        <p className="rounded-lg border border-[#e5e1d8] bg-white p-8 text-center text-sm text-[#6b6460]">
          {displayedRequirements.length ? t.noMatches : t.empty}
        </p>
      )}
      {visible.map((requirement) => {
        const reviewOpen = openReview?.requirementId === requirement.id && openReview.versionId === selectedId;
        const linked = measures.filter((measure) => measure.securityRequirementIds?.includes(requirement.id));
        const linkedRisks = linkedRisksByRequirement.get(requirement.id) ?? [];
        return (
          <article key={requirement.id} className="rounded-lg border border-[#e5e1d8] bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1a1917]">
                <span className="mr-2 font-mono text-[#6b6460]">{requirementCode(requirement.number)}</span>{requirement.title}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#f4f1ec] px-2 py-1 text-xs text-[#3d3a36]">{t.implementationStatuses[requirement.implementationStatus]}</span>
                {requirement.archived && <span className="text-xs text-[#6b6460]">{t.archived}</span>}
                {selectedId && <button type="button" aria-expanded={reviewOpen} className={buttonClass}
                  onClick={() => setOpenReview(reviewOpen ? undefined : { requirementId: requirement.id, versionId: selectedId })}>
                  {reviewT.title}
                </button>}
                {editable && <button type="button" disabled={form !== null} onClick={() => open(requirement)} className={buttonClass}>
                  <Pencil size={14} /> {t.edit}
                </button>}
              </div>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              {requirement.librarySource && <div>
                <dt className="sr-only">{library.requirements.title}</dt>
                <dd className="text-xs text-[#6b6460]">{library.requirements.origin(requirement.librarySource.name, requirement.librarySource.version)}</dd>
              </div>}
              {requirement.rationale && <div><dt className="font-medium">{t.rationale}</dt><dd className="whitespace-pre-wrap">{requirement.rationale}</dd></div>}
              <div><dt className="font-medium">{t.criteria}</dt><dd className="whitespace-pre-wrap">{requirement.acceptanceCriteria}</dd></div>
              <div><dt className="font-medium">{t.owner}</dt><dd>{requirement.owner || t.unassigned}</dd></div>
              {requirement.verificationMethod && <div>
                <dt className="font-medium">{t.verificationMethod}</dt>
                <dd className="whitespace-pre-wrap break-words">{requirement.verificationMethod}</dd>
              </div>}
              {requirement.references && <div><dt className="font-medium">{t.references}</dt><dd>{requirement.references}</dd></div>}
              {catalogue && <RequirementVerificationLinks links={requirement} catalogue={catalogue} projectId={projectId}
                archivedVersionId={archived ? selectedId ?? undefined : undefined} />}
              {(catalogue || linkedRisks.length > 0) && <div>
                <dt className="font-medium">{t.linkedRisks}</dt>
                <dd>
                  {linkedRisks.length ? (
                    <ul className="space-y-0.5">
                      {linkedRisks.map((risk) => {
                        const label = `${risk.diagramName} · ${risk.componentLabel} · ${risk.riskLabel}`;
                        return (
                          <li key={JSON.stringify([risk.diagramId, risk.componentId, risk.riskId])} className="break-words">
                            {archived || !workingVersionId ? label : risk.diagramId === diagramId ? (
                              <button type="button" className="text-left text-indigo-700 hover:underline" onClick={() => onOpenRisk(risk)}>
                                {label}
                              </button>
                            ) : (
                              <Link href={riskAssessmentHref(risk, workingVersionId)} prefetch={false} className="text-indigo-700 hover:underline">
                                {label}
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : t.noRiskLinks}
                </dd>
              </div>}
              {!archived && <div>
                <dt className="font-medium">{t.diagramMeasures}</dt>
                <dd>{linked.length ? linked.map((measure) => `${measure.componentLabel} · ${measure.title}`).join(', ') : t.noLinks}</dd>
              </div>}
            </dl>
            {reviewOpen && selectedId && <RequirementAiReview key={`${selectedId}:${requirement.id}:${requirement.revision}`}
              projectId={projectId} versionId={selectedId} requirementId={requirement.id} revision={requirement.revision} editable={editable && !requirement.archived} />}
          </article>
        );
      })}
    </div>
  );
}
