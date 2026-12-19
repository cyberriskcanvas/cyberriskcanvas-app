'use client';

import { useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';
import { useVerificationT } from '@/i18n/verification';
import { useVersionComparisonT } from '@/i18n/versionComparison';
import { useLanguageStore } from '@/store/languageStore';
import { downloadPdf } from '@/utils/pdf';
import { versionComparisonDocument, versionComparisonFilename, type ComparisonReport } from '@/utils/versionComparisonPdf';

export function VersionComparisonPdfButton({ report, className }: { report: ComparisonReport; className: string }) {
  const t = useVersionComparisonT();
  const verification = useVerificationT();
  const language = useLanguageStore((state) => state.lang);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(false);

  async function download() {
    if (downloading) return;
    setDownloading(true);
    setError(false);
    try {
      await downloadPdf(versionComparisonDocument(report, language, t, verification), versionComparisonFilename(report, language));
    } catch {
      setError(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div>
      <button type="button" className={className} title={t.pdf.scope} disabled={downloading} onClick={download}>
        {downloading ? <RefreshCw size={14} className="animate-spin" /> : <FileText size={14} />}
        {downloading ? t.pdf.downloading : t.pdf.download}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{t.pdf.error}</p>}
    </div>
  );
}
