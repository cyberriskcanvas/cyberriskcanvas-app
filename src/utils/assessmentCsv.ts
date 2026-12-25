import type { Lang } from '@/store/languageStore';
import { formatCsv } from './csv';
import type { AssessmentRow } from './riskAssessmentTable';

type AssessmentCsvContext = { productName: string; diagramName: string; versionNumber: number | null };
type AssessmentCsvLabels = { product: string; diagram: string; version: string; component: string; columns: readonly string[] };

export function formatAssessmentCsv(
  rows: readonly AssessmentRow[], context: AssessmentCsvContext, labels: AssessmentCsvLabels, language: Lang,
) {
  const { productName, diagramName, versionNumber } = context;
  const prefix = [productName, diagramName, String(versionNumber ?? '')];
  return formatCsv(
    [labels.product, labels.diagram, labels.version, labels.component, ...labels.columns],
    rows.map((row) => [...prefix, row.componentLabel, ...row.cells]),
    language,
  );
}

export function assessmentCsvFilename({ diagramName, versionNumber }: AssessmentCsvContext, table: string, day: string) {
  const slug = (value: string) => value.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72);
  const version = versionNumber === null ? '' : `v${versionNumber}`;
  return [slug(diagramName) || 'diagram', slug(table) || 'assessment', version, day].filter(Boolean).join('-') + '.csv';
}
