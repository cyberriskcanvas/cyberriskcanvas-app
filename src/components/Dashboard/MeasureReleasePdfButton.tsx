'use client';

import { useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { measureExportFilename } from '@/utils/measureExport';
import { measureReleaseDocument, type MeasureRelease, type MeasureReleaseExportRow } from '@/utils/measureReleasePdf';
import { localDateKey } from '@/utils/measurePlanning';
import { downloadPdf } from '@/utils/pdf';

export function MeasureReleasePdfButton({ release, getRows, disabled, className }: {
  release: MeasureRelease;
  getRows: () => MeasureReleaseExportRow[];
  disabled: boolean;
  className: string;
}) {
  const { t, language } = useMeasurePlanningT();
  const verification = useVerificationT();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(false);

  async function download() {
    if (disabled || downloading) return;
    setDownloading(true);
    setError(false);
    try {
      const day = release.frozenAt?.toISOString().slice(0, 10) ?? localDateKey(new Date());
      const name = measureExportFilename(language, day, {
        name: release.projectName, versionNumber: release.number, frozen: true,
      }, 'pdf');
      await downloadPdf(measureReleaseDocument(release, getRows(), language, t, verification), name);
    } catch {
      setError(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div>
      <button type="button" className={className} disabled={disabled || downloading} onClick={download}>
        {downloading ? <RefreshCw size={14} className="animate-spin" /> : <FileText size={14} />}
        {downloading ? t.archive.pdf.exporting : t.archive.pdf.download}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{t.archive.pdf.error}</p>}
    </div>
  );
}
