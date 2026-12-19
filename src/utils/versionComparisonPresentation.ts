import type { useVerificationT } from '@/i18n/verification';
import type { VersionComparisonT } from '@/i18n/versionComparison';
import type { SecurityTestStatus } from '@/types';
import type { VerificationStatus } from './measureVerification';
import type { VersionChange, VersionComparison } from './projectVersionDiff';

export type ComparisonVersion = { number: number; label: string; status: string };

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
  verification: ReturnType<typeof useVerificationT>,
) {
  const testResult = category === 'tests' && field.name === 'status';
  const label = testResult ? verification.details.result : t.fields[field.name as keyof typeof t.fields] ?? field.name;
  function display(value: string) {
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
  return { label, before: display(field.before), after: display(field.after) };
}
