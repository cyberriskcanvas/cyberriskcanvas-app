import type { Content, ContentStack } from 'pdfmake/interfaces';
import type { useVerificationT } from '@/i18n/verification';
import type { VersionComparisonT } from '@/i18n/versionComparison';
import type { Lang } from '@/store/languageStore';
import { BRAND, dataTable, pdfDocument } from './pdf';
import { changeCategories, type VersionComparison } from './projectVersionDiff';
import {
  comparisonVersionLabel, comparisonWarnings, filterVersionChanges, presentVersionField,
  type ComparisonVersion, type VersionComparisonFilters,
} from './versionComparisonPresentation';

export type ComparisonReport = {
  projectName: string;
  base: ComparisonVersion;
  target: ComparisonVersion;
  comparison: VersionComparison;
  filters: VersionComparisonFilters;
  comparedAt: Date;
};

export function versionComparisonFilename(report: ComparisonReport, language: Lang) {
  const project = report.projectName.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72);
  const label = language === 'de' ? 'versionsvergleich' : 'version-comparison';
  return `${project || 'product'}-${label}-v${report.base.number}-v${report.target.number}-${report.comparedAt.toISOString().slice(0, 10)}.pdf`;
}

export function versionComparisonDocument(
  report: ComparisonReport,
  language: Lang,
  t: VersionComparisonT,
  verification: ReturnType<typeof useVerificationT>,
) {
  const { projectName, base, target, comparison, filters, comparedAt } = report;
  const date = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
  }).format(comparedAt);
  const changes = filterVersionChanges(comparison.changes, filters, t, verification);
  const warnings = comparisonWarnings(comparison, base, target, t);
  const heading = (text: string): Content => ({
    text, fontSize: 13, bold: true, color: BRAND, margin: [0, 14, 0, 6], headlineLevel: 1,
  });
  const fact = (name: string, value: string): ContentStack => ({
    stack: [{ text: name, bold: true }, { text: value }],
  });
  const content: Content[] = [
    { text: t.title, fontSize: 22, bold: true, color: BRAND, margin: [0, 0, 0, 8] },
    { text: projectName, fontSize: 15, bold: true, margin: [0, 0, 0, 10] },
    { columns: [fact(t.base, comparisonVersionLabel(base, t)), fact(t.target, comparisonVersionLabel(target, t))], columnGap: 12 },
    { text: t.pdf.comparedAt(date), color: '#52525b', margin: [0, 8, 0, 8] },
    { columns: [fact(t.category, filters.category ? t.categories[filters.category] : t.all),
      fact(t.change, filters.kind ? t.kinds[filters.kind] : t.all)], columnGap: 12 },
  ];
  if (filters.query.trim()) content.push({ ...fact(t.search, filters.query.trim()), margin: [0, 8, 0, 0] });
  content.push({ text: t.pdf.total(changes.length, comparison.changes.length), margin: [0, 8, 0, 0] });

  if (changes.some(({ fields }) => fields.some(({ truncated }) => truncated))) warnings.push(t.pdf.preview);
  if (warnings.length > 0) {
    content.push(heading(t.pdf.warnings), { ul: warnings, color: '#92400e', fontSize: 9 });
  }
  if (changes.length === 0) {
    content.push({ text: comparison.changes.length > 0 ? t.noMatches : t.noChanges, margin: [0, 12, 0, 0] });
  }
  for (const category of changeCategories) {
    const rows = changes.filter((change) => change.category === category).flatMap((change) => {
      const item = [`${t.kinds[change.kind]} · ${change.label}`, change.location].filter(Boolean).join('\n');
      if (change.fields.length === 0) return [[item, '—', '—', '—']];
      return change.fields.map((field) => {
        const { label, before, after } = presentVersionField(category, field, t, verification);
        return [item, label, before, after];
      });
    });
    if (rows.length === 0) continue;
    content.push(heading(t.categories[category]), dataTable(
      [t.pdf.item, t.pdf.field, t.base, t.target], rows,
      { fontSize: 9, padding: 3, widths: { 0: 55, 1: 30 }, allowRowBreaks: true },
    ));
  }
  if (comparison.review.length > 0) {
    content.push(
      heading(t.review(comparison.review.length)),
      { text: t.pdf.reviewScope, color: '#52525b', margin: [0, 0, 0, 5] },
      dataTable([t.fields.label, t.pdf.location, t.pdf.reason], comparison.review.map((risk) => [
        risk.label, risk.location, risk.reasons.map((reason) => t.reasons[reason]).join('\n'),
      ]), { fontSize: 9, widths: { 0: 54, 1: 54 }, allowRowBreaks: true }),
    );
  }

  return pdfDocument(content, {
    info: { title: `${projectName} · ${t.title} · v${base.number} - v${target.number}`, author: 'CyberRisk Canvas' },
    footer: (page, pages) => ({
      columns: [{ text: `CyberRisk Canvas · v${base.number} - v${target.number}` }, { text: t.pdf.page(page, pages), alignment: 'right' }],
      margin: [40, 10, 40, 0],
      fontSize: 8,
      color: '#52525b',
    }),
    pageBreakBefore(current, container) {
      return current.headlineLevel === 1 && container.getFollowingNodesOnPage().length === 0;
    },
  });
}
