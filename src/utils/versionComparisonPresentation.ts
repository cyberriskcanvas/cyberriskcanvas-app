import type { useVerificationT } from '@/i18n/verification';
import type { VersionComparisonT } from '@/i18n/versionComparison';
import type { SecurityTestStatus } from '@/types';
import type { VerificationStatus } from './measureVerification';
import { changeCategories, changeKinds, riskTreatmentField, type ChangeCategory, type ChangeKind, type VersionChange, type VersionComparison } from './projectVersionDiff';
import { readRequirementImplementationStatus } from './productSecurityRequirements';
import { requirementVerificationField } from './requirementVerification';

export type ComparisonVersion = { number: number; label: string; status: string };
export type VersionComparisonFilters = { category: ChangeCategory | ''; kind: ChangeKind | ''; query: string };
type VerificationLabels = ReturnType<typeof useVerificationT>;

export function readVersionComparisonFilters(fragment: string): VersionComparisonFilters {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  return {
    category: changeCategories.find((category) => category === params.get('category')) ?? '',
    kind: changeKinds.find((kind) => kind === params.get('kind')) ?? '',
    query: params.get('q') ?? '',
  };
}

export function versionComparisonFilterFragment({ category, kind, query }: VersionComparisonFilters) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (kind) params.set('kind', kind);
  if (query) params.set('q', query);
  return params.toString();
}

const searchText = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export function filterVersionChanges(
  changes: readonly VersionChange[],
  { category, kind, query }: VersionComparisonFilters,
  t: VersionComparisonT,
  verification: VerificationLabels,
) {
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean);
  return changes.filter((change) => {
    if ((category && change.category !== category) || (kind && change.kind !== kind)) return false;
    if (terms.length === 0) return true;
    const text = [change.label, change.location, t.categories[change.category], t.kinds[change.kind]];
    for (const field of change.fields) {
      const { label, before, after } = presentVersionField(change.category, field, t, verification);
      text.push(label, field.before, field.after, before, after);
    }
    const haystack = searchText(text.join('\n'));
    return terms.every((term) => haystack.includes(term));
  });
}

export function comparisonVersionLabel(version: ComparisonVersion, t: VersionComparisonT) {
  const status = version.status === 'active' ? t.active : t.frozen;
  return `v${version.number}${version.label ? ` · ${version.label}` : ''} · ${status}`;
}

export function comparisonWarnings(
  comparison: VersionComparison, base: ComparisonVersion, target: ComparisonVersion, t: VersionComparisonT,
) {
  const warnings: string[] = [];
  const missingCi = [
    comparison.missingCi.base ? `v${base.number}` : '',
    comparison.missingCi.target ? `v${target.number}` : '',
  ].filter(Boolean);
  const parts = (values: string[]) => values.map((value) => value || t.defaultPart).join(', ');
  if (comparison.missingArchitecture) warnings.push(t.missingArchitecture);
  if (missingCi.length > 0) warnings.push(t.missingCi(missingCi.join(', ')));
  if (!comparison.sbomCompared) warnings.push(t.noSboms);
  if (comparison.sbomBaseOnly.length > 0) warnings.push(`${t.baseOnly} · ${parts(comparison.sbomBaseOnly)}`);
  if (comparison.sbomTargetOnly.length > 0) warnings.push(`${t.targetOnly} · ${parts(comparison.sbomTargetOnly)}`);
  return warnings;
}

export function presentVersionField(
  category: VersionChange['category'],
  field: VersionChange['fields'][number],
  t: VersionComparisonT,
  verification: VerificationLabels,
) {
  const testResult = category === 'tests' && field.name === 'status';
  const linkField = requirementVerificationField(field.name);
  const treatment = riskTreatmentField(field.name);
  const label = testResult ? verification.details.result : t.fields[linkField ?? treatment ?? field.name as keyof typeof t.fields] ?? field.name;
  function display(value: string, linkStatus: typeof field.beforeLinkStatus) {
    if (treatment === 'linkedAsset' && linkStatus === 'missing') return `${t.unavailableAsset} (${value})`;
    if (treatment) return value || '—';
    if (linkField && linkStatus) {
      const status = linkField === 'linkedEvidence' ? t.unavailableEvidence : verification.testStatuses[linkStatus];
      return `${value} · ${status}`;
    }
    if (field.name === 'implementationStatus') {
      const status = readRequirementImplementationStatus(value);
      if (status) return t.implementationStatuses[status];
    }
    if (field.name === 'verification' && Object.hasOwn(verification.statuses, value)) {
      return verification.statuses[value as VerificationStatus];
    }
    if (testResult && Object.hasOwn(verification.testStatuses, value)) {
      return verification.testStatuses[value as SecurityTestStatus];
    }
    if (value === 'true') return t.yes;
    if (value === 'false') return t.no;
    return value || '—';
  }
  return { label, before: display(field.before, field.beforeLinkStatus), after: display(field.after, field.afterLinkStatus) };
}
