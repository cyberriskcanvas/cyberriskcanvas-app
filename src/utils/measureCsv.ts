import type { Lang } from '@/store/languageStore';
import type { MeasureExportRow } from './measureExport';
import type { VerificationStatus } from './measureVerification';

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
  statuses: Record<MeasureExportRow['status'], string>;
  verificationStatuses: Record<VerificationStatus, string>;
};

function csvCell(value: string) {
  // Spreadsheet clients can interpret quoted cells as formulas. Keep those values as text.
  const asText = /^[\t\r\n]/.test(value) || /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(value);
  return `"${(asText ? "'" + value : value).replace(/"/g, '""')}"`;
}

export function formatMeasureCsv(rows: readonly MeasureExportRow[], labels: Labels, language: Lang): string {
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
