import type { useVerificationT } from '@/i18n/verification';
import type { VersionComparisonT } from '@/i18n/versionComparison';
import type { Lang } from '@/store/languageStore';
import { formatCsv } from './csv';
import type { VersionComparison } from './projectVersionDiff';
import {
  comparisonVersionLabel, filterVersionChanges, presentVersionField, type ComparisonVersion, type VersionComparisonFilters,
} from './versionComparisonPresentation';

export type ComparisonReport = {
  projectName: string;
  base: ComparisonVersion;
  target: ComparisonVersion;
  comparison: VersionComparison;
  filters: VersionComparisonFilters;
  comparedAt: Date;
};

export function versionComparisonFilename(report: ComparisonReport, language: Lang, format: 'pdf' | 'csv') {
  const project = report.projectName.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72);
  const label = language === 'de' ? 'versionsvergleich' : 'version-comparison';
  return `${project || 'product'}-${label}-v${report.base.number}-v${report.target.number}-${report.comparedAt.toISOString().slice(0, 10)}.${format}`;
}

export function formatVersionComparisonCsv(
  report: ComparisonReport, language: Lang, t: VersionComparisonT, verification: ReturnType<typeof useVerificationT>,
): string {
  const { projectName, base, target, comparedAt, comparison, filters } = report;
  const context = [projectName, comparisonVersionLabel(base, t), comparisonVersionLabel(target, t), comparedAt.toISOString()];
  const columns = [
    t.csv.product, t.base, t.target, t.csv.comparedAt, t.category, t.change, t.fields.label, t.location,
    t.field, t.csv.before, t.csv.after, t.csv.truncated,
  ];
  const records = filterVersionChanges(comparison.changes, filters, t, verification).flatMap((change) => {
    const item = [...context, t.categories[change.category], t.kinds[change.kind], change.label, change.location ?? ''];
    if (change.fields.length === 0) return [[...item, '', '', '', t.no]];
    return change.fields.map((field) => {
      const { label, before, after } = presentVersionField(change.category, field, t, verification);
      return [...item, label, field.before ? before : '', field.after ? after : '', field.truncated ? t.yes : t.no];
    });
  });
  return formatCsv(columns, records, language);
}
