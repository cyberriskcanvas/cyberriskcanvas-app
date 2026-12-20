'use client';

import type { getRequirementVerification } from '@/actions/productSecurityRequirements';
import { useSecurityRequirementsT } from '@/i18n/securityRequirements';
import { useVerificationT } from '@/i18n/verification';
import { measureEvidenceDownloadHref } from '@/utils/measureEvidence';
import type { SecurityRequirementDraft } from '@/utils/productSecurityRequirements';
import { requirementTestKey } from '@/utils/requirementVerification';

export type RequirementVerificationCatalogue = NonNullable<Awaited<ReturnType<typeof getRequirementVerification>>['catalogue']>;
type Links = Pick<SecurityRequirementDraft, 'testLinks' | 'evidenceIds'>;

export function RequirementVerificationLinks({ links, catalogue, onChange, projectId, archivedVersionId }: {
  links: Links;
  catalogue: RequirementVerificationCatalogue;
  onChange?: (links: Links) => void;
  projectId: string;
  archivedVersionId?: string;
}) {
  const t = useSecurityRequirementsT();
  const verification = useVerificationT();
  const selectedTests = new Set((links.testLinks ?? []).map(requirementTestKey));
  const selectedFiles = new Set(links.evidenceIds);
  const testsByKey = new Map(catalogue.tests.map((test) => [requirementTestKey(test), test]));
  const filesById = new Map(catalogue.evidence.map((file) => [file.id, file]));
  const tests = onChange ? [...new Set([...testsByKey.keys(), ...selectedTests])] : [...selectedTests];
  const files = onChange ? [...new Set([...filesById.keys(), ...selectedFiles])] : [...selectedFiles];

  if (!onChange && tests.length === 0 && files.length === 0) return null;

  const testItems = tests.map((key) => {
    const test = testsByKey.get(key);
    const text = test
      ? `${test.diagramName} · ${test.componentLabel} · ${test.title} · ${verification.testStatuses[test.status]}`
      : t.missingLinkedTest;
    return <li key={key}>{onChange ? (
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={selectedTests.has(key)} onChange={(event) => {
          const current = links.testLinks ?? [];
          const next = event.target.checked && test
            ? [...current, { diagramId: test.diagramId, componentId: test.componentId, testId: test.testId }]
            : current.filter((link) => requirementTestKey(link) !== key);
          onChange({ testLinks: next });
        }} />
        {text}
      </label>
    ) : text}</li>;
  });
  const evidenceItems = files.map((id) => {
    const file = filesById.get(id);
    return <li key={id}>{onChange ? (
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={selectedFiles.has(id)} onChange={(event) => {
          const current = links.evidenceIds ?? [];
          onChange({ evidenceIds: event.target.checked && file ? [...current, id] : current.filter((value) => value !== id) });
        }} />
        {file ? `${file.name} · ${file.diagramName}` : t.missingLinkedEvidence}
      </label>
    ) : file ? (
      <a className="break-all text-indigo-700 hover:underline" href={measureEvidenceDownloadHref(projectId, id, archivedVersionId)}>
        {file.name}
      </a>
    ) : t.missingLinkedEvidence}</li>;
  });

  if (onChange) {
    return (
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <fieldset className="min-w-0 rounded-md border border-[#ded9cf] px-3 py-2">
          <legend className="px-1 font-medium">{t.linkedTests}</legend>
          {tests.length ? <ul className="max-h-44 space-y-2 overflow-auto break-words">{testItems}</ul> : <p>{t.noAvailableTests}</p>}
        </fieldset>
        <fieldset className="min-w-0 rounded-md border border-[#ded9cf] px-3 py-2">
          <legend className="px-1 font-medium">{t.linkedEvidence}</legend>
          {files.length ? <ul className="max-h-44 space-y-2 overflow-auto break-words">{evidenceItems}</ul> : <p>{t.noAvailableEvidence}</p>}
        </fieldset>
      </div>
    );
  }
  return (
    <>
      {tests.length > 0 && <div><dt className="font-medium">{t.linkedTests}</dt><dd><ul>{testItems}</ul></dd></div>}
      {files.length > 0 && <div><dt className="font-medium">{t.linkedEvidence}</dt><dd><ul>{evidenceItems}</ul></dd></div>}
    </>
  );
}
