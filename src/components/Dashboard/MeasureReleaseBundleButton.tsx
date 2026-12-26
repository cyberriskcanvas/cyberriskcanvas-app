'use client';

import { Archive, RefreshCw } from 'lucide-react';
import { getMeasureReleaseBasis } from '@/actions/measurePlanning';
import { useArchiveDownload } from '@/hooks/useArchiveDownload';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { formatMeasureCsv, measureCsvLabels } from '@/utils/measureCsv';
import { measureExportFilename } from '@/utils/measureExport';
import { localDateKey } from '@/utils/measurePlanning';
import { buildMeasureReleaseBundle, type MeasureReleaseBundleRow } from '@/utils/measureReleaseBundle';
import { measureReleaseDocument, type MeasureRelease } from '@/utils/measureReleasePdf';
import { renderPdfBytes } from '@/utils/pdf';
import { MAX_BUNDLE_EVIDENCE_MIB } from '@/utils/releaseArchive';

export function MeasureReleaseBundleButton({ projectId, versionId, release, getRows, disabled, className }: {
  projectId: string;
  versionId: string;
  release: MeasureRelease;
  getRows: () => MeasureReleaseBundleRow[];
  disabled: boolean;
  className: string;
}) {
  const { t, language } = useMeasurePlanningT();
  const verification = useVerificationT();
  const labels = t.archive.bundle;
  const { downloading, progress, error, unavailable, run } = useArchiveDownload();

  function download() {
    if (disabled) return;
    void run(async ({ signal, onProgress }) => {
      const rows = getRows();
      const basis = await getMeasureReleaseBasis(projectId, versionId);
      signal.throwIfAborted();
      const result = await buildMeasureReleaseBundle({
        projectId, versionId, release, ...basis, rows,
        renderPdf: () => renderPdfBytes(measureReleaseDocument(release, rows, language, t, verification)),
        csv: formatMeasureCsv(rows, measureCsvLabels(t, verification), language),
        signal,
        onProgress,
      });
      const day = release.frozenAt?.toISOString().slice(0, 10) ?? localDateKey(new Date());
      const filename = measureExportFilename(language, day, { name: release.projectName, versionNumber: release.number, frozen: true }, 'zip');
      return { ...result, filename };
    });
  }

  return (
    <div>
      <button type="button" className={className} disabled={disabled || downloading} onClick={download}>
        {downloading ? <RefreshCw size={14} className="animate-spin" /> : <Archive size={14} />}
        {labels.download}
      </button>
      {downloading && <p role="status" className="mt-1 text-xs text-[#6b6460]">
        {progress ? labels.progress(progress.processed, progress.total) : labels.preparing}
      </p>}
      {error && <p role="alert" className="mt-1 text-xs text-red-700">
        {error === 'size' ? labels.size(MAX_BUNDLE_EVIDENCE_MIB) : error === 'count' ? labels.count : labels.error}
      </p>}
      {unavailable > 0 && <p role="status" className="mt-1 text-xs text-amber-900">{labels.unavailable(unavailable)}</p>}
    </div>
  );
}
