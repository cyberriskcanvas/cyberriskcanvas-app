'use client';

import { Download } from 'lucide-react';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { downloadCsv } from '@/utils/csv';
import { formatMeasureCsv, measureCsvLabels } from '@/utils/measureCsv';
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
    const csv = formatMeasureCsv(getRows(), measureCsvLabels(t, verification), language);
    downloadCsv(csv, measureExportFilename(language, localDateKey(new Date()), product));
  }

  return (
    <button type="button" className={className} disabled={disabled || count === 0}
      onClick={download} title={t.csv.scope(count)}>
      <Download size={14} /> {t.csv.download} <span className="tabular-nums">({count})</span>
    </button>
  );
}
