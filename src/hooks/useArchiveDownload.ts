'use client';

import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '@/utils/download';
import { ReleaseArchiveLimitError } from '@/utils/releaseArchive';

export type ArchiveDownloadError = 'size' | 'count' | 'failed';

export function useArchiveDownload() {
  const request = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<{ processed: number; total: number } | null>(null);
  const [error, setError] = useState<ArchiveDownloadError | null>(null);
  const [unavailable, setUnavailable] = useState(0);

  useEffect(() => () => request.current?.abort(), []);

  function resetFeedback() {
    setError(null);
    setUnavailable(0);
  }

  async function run(
    task: (ctx: { signal: AbortSignal; onProgress: (processed: number, total: number) => void }) => Promise<{
      blob: Blob; filename: string; unavailable: number;
    }>,
  ) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setDownloading(true);
    setProgress(null);
    setError(null);
    setUnavailable(0);
    try {
      const result = await task({
        signal: controller.signal,
        onProgress: (processed, total) => setProgress({ processed, total }),
      });
      controller.signal.throwIfAborted();
      downloadBlob(result.blob, result.filename);
      setUnavailable(result.unavailable);
    } catch (problem) {
      if (!controller.signal.aborted) {
        setError(problem instanceof ReleaseArchiveLimitError ? problem.limit : 'failed');
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  return { downloading, progress, error, unavailable, resetFeedback, run };
}
