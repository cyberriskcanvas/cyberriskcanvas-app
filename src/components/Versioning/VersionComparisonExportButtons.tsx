'use client';

import { useState } from 'react';
import { Download, FileText, RefreshCw } from 'lucide-react';
import { useVerificationT } from '@/i18n/verification';
import { useVersionComparisonT } from '@/i18n/versionComparison';
import { useLanguageStore } from '@/store/languageStore';
import { downloadCsv } from '@/utils/csv';
import { downloadPdf } from '@/utils/pdf';
import { formatVersionComparisonCsv, versionComparisonFilename, type ComparisonReport } from '@/utils/versionComparisonExport';
import { versionComparisonDocument } from '@/utils/versionComparisonPdf';

export function VersionComparisonExportButtons({ report, hasChanges, className }: {
  report: ComparisonReport;
  hasChanges: boolean;
  className: string;
}) {
  const t = useVersionComparisonT();
  const verification = useVerificationT();
  const language = useLanguageStore((state) => state.lang);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(false);

  function exportCsv() {
    if (!hasChanges) return;
    downloadCsv(formatVersionComparisonCsv(report, language, t, verification), versionComparisonFilename(report, language, 'csv'));
  }

  async function exportPdf() {
    if (downloading) return;
    setDownloading(true);
    setError(false);
    try {
      await downloadPdf(versionComparisonDocument(report, language, t, verification), versionComparisonFilename(report, language, 'pdf'));
    } catch {
      setError(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-2">
      <button type="button" className={className} title={t.exportScope} disabled={!hasChanges} onClick={exportCsv}>
        <Download size={14} /> {t.csv.download}
      </button>
      <div>
        <button type="button" className={className} title={t.exportScope} disabled={downloading} onClick={exportPdf}>
          {downloading ? <RefreshCw size={14} className="animate-spin" /> : <FileText size={14} />}
          {downloading ? t.pdf.downloading : t.pdf.download}
        </button>
        {error && <p role="alert" className="mt-1 text-xs text-red-700">{t.pdf.error}</p>}
      </div>
    </div>
  );
}
