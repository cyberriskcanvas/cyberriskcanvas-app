'use client';

import { useEffect, useRef, useState } from 'react';
import { Archive, RefreshCw } from 'lucide-react';
import { getMeasureReleaseBasis } from '@/actions/measurePlanning';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import { useVerificationT } from '@/i18n/verification';
import { formatMeasureCsv, measureCsvLabels } from '@/utils/measureCsv';
import { measureExportFilename } from '@/utils/measureExport';
import { localDateKey } from '@/utils/measurePlanning';
import {
  buildMeasureReleaseBundle, MAX_BUNDLE_EVIDENCE_MIB, MeasureBundleLimitError, type MeasureReleaseBundleRow,
} from '@/utils/measureReleaseBundle';
import { measureReleaseDocument, type MeasureRelease } from '@/utils/measureReleasePdf';
import { renderPdfBytes } from '@/utils/pdf';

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
  const request = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{ processed: number; total: number } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<'size' | 'count' | 'failed' | null>(null);
  const [unavailable, setUnavailable] = useState(0);

  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (disabled || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setDownloading(true);
    setProgress(null);
    setError(null);
    setUnavailable(0);
    try {
      const rows = getRows();
      const basis = await getMeasureReleaseBasis(projectId, versionId);
      controller.signal.throwIfAborted();
      const { blob, unavailable } = await buildMeasureReleaseBundle({
        projectId, versionId, release, ...basis, rows,
        renderPdf: () => renderPdfBytes(measureReleaseDocument(release, rows, language, t, verification)),
        csv: formatMeasureCsv(rows, measureCsvLabels(t, verification), language),
        signal: controller.signal,
        onProgress: (processed, total) => setProgress({ processed, total }),
      });
      controller.signal.throwIfAborted();
      const day = release.frozenAt?.toISOString().slice(0, 10) ?? localDateKey(new Date());
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = measureExportFilename(language, day, { name: release.projectName, versionNumber: release.number, frozen: true }, 'zip');
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setUnavailable(unavailable);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof MeasureBundleLimitError ? error.limit : 'failed');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setDownloading(false);
    }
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
