import type { Lang } from '@/store/languageStore';
import type { PersonalMeasure } from './measurePlanning';
import type { VerificationStatus } from './measureVerification';

export type MeasureCsvRow = Pick<PersonalMeasure, 'projectName' | 'versionNumber' | 'diagramName' | 'componentLabel' |
  'title' | 'owner' | 'dueDate' | 'status' | 'verification'>;

type Labels = {
  product: string;
  version: string;
  diagram: string;
  component: string;
  measure: string;
  owner: string;
  dueDate: string;
  status: string;
  verification: string;
  statuses: Record<MeasureCsvRow['status'], string>;
  verificationStatuses: Record<VerificationStatus, string>;
};

function csvCell(value: string) {
  // Spreadsheet clients can interpret quoted cells as formulas. Keep those values as text.
  const asText = /^[\t\r\n]/.test(value) || /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(value);
  return `"${(asText ? "'" + value : value).replace(/"/g, '""')}"`;
}

export function formatMeasureCsv(rows: readonly MeasureCsvRow[], labels: Labels, language: Lang): string {
  const columns = [
    labels.product, labels.version, labels.diagram, labels.component, labels.measure, labels.owner,
    labels.dueDate, labels.status, labels.verification,
  ];
  const records = rows.map((row) => [
    row.projectName, String(row.versionNumber), row.diagramName, row.componentLabel, row.title, row.owner,
    row.dueDate ?? '', labels.statuses[row.status], labels.verificationStatuses[row.verification],
  ]);
  const separator = language === 'de' ? ';' : ',';
  return '\uFEFF' + [columns, ...records].map((record) => record.map(csvCell).join(separator)).join('\r\n') + '\r\n';
}

export function measureCsvFilename(language: Lang, day: string, product?: { name: string; versionNumber: number; frozen?: boolean }) {
  if (!product) return `${language === 'de' ? 'meine-massnahmen' : 'my-measures'}-${day}.csv`;
  const slug = product.name.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72);
  const label = language === 'de' ? 'massnahmen' : 'measures';
  const release = product.frozen ? (language === 'de' ? '-freigabe' : '-release') : '';
  return `${slug || 'product'}-${label}${release}-v${product.versionNumber}-${day}.csv`;
}
