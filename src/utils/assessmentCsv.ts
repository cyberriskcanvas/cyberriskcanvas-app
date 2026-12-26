import type { Lang } from '@/store/languageStore';
import { formatCsv } from './csv';
import type { AssessmentRow } from './riskAssessmentTable';

type AssessmentCsvContext = { productName: string; diagramName: string; versionNumber: number | null };
type AssessmentCsvLabels = { product: string; diagram: string; version: string; component: string; columns: readonly string[] };

export function assessmentTableData(
  rows: readonly AssessmentRow[], context: AssessmentCsvContext, labels: AssessmentCsvLabels,
) {
  const { productName, diagramName, versionNumber } = context;
  const prefix = [productName, diagramName, String(versionNumber ?? '')];
  return {
    columns: [labels.product, labels.diagram, labels.version, labels.component, ...labels.columns],
    records: rows.map((row) => [...prefix, row.componentLabel, ...row.cells]),
  };
}

export function formatAssessmentCsv(
  rows: readonly AssessmentRow[], context: AssessmentCsvContext, labels: AssessmentCsvLabels, language: Lang,
) {
  const { columns, records } = assessmentTableData(rows, context, labels);
  return formatCsv(columns, records, language);
}

export function assessmentCsvFilename(
  { diagramName, versionNumber }: AssessmentCsvContext, table: string, day: string, extension: 'csv' | 'xlsx' = 'csv',
) {
  const slug = (value: string) => value.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72);
  const version = versionNumber === null ? '' : `v${versionNumber}`;
  return [slug(diagramName) || 'diagram', slug(table) || 'assessment', version, day].filter(Boolean).join('-') + `.${extension}`;
}
