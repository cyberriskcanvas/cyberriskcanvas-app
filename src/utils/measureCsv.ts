import type { Lang } from '@/store/languageStore';
import type { useMeasurePlanningT } from '@/i18n/measurePlanning';
import type { useVerificationT } from '@/i18n/verification';
import { formatCsv } from './csv';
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

export function measureCsvLabels(t: ReturnType<typeof useMeasurePlanningT>['t'], verification: ReturnType<typeof useVerificationT>): Labels {
  return {
    product: t.csv.product, version: t.csv.version, diagram: t.csv.diagram,
    component: t.component, measure: t.measure, owner: t.owner, dueDate: t.dueDate, status: t.status,
    verification: verification.title, statuses: t.statuses, verificationStatuses: verification.statuses,
  };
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
  return formatCsv(columns, records, language);
}
