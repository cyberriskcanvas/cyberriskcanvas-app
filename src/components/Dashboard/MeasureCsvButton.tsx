'use client';

import { Download } from 'lucide-react';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { formatMeasureCsv } from '@/utils/measureCsv';
import { measureExportFilename, type MeasureExportRow } from '@/utils/measureExport';
import { localDateKey } from '@/utils/measurePlanning';

export function MeasureCsvButton({ count, getRows, product, disabled, className }: {
  count: number;
  getRows: () => MeasureExportRow[];
  product?: { name: string; versionNumber: number; frozen?: boolean };
  disabled?: boolean;
  className: string;
}) {
  const { t, language } = useMeasurePlanningT();
  const verification = useVerificationT();

  function download() {
    const csv = formatMeasureCsv(getRows(), {
      product: t.csv.product, version: t.csv.version, diagram: t.csv.diagram,
      component: t.component, measure: t.measure, owner: t.owner, dueDate: t.dueDate, status: t.status,
      verification: verification.title, statuses: t.statuses, verificationStatuses: verification.statuses,
    }, language);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = measureExportFilename(language, localDateKey(new Date()), product);
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button type="button" className={className} disabled={disabled || count === 0}
      onClick={download} title={t.csv.scope(count)}>
      <Download size={14} /> {t.csv.download} <span className="tabular-nums">({count})</span>
    </button>
  );
}
