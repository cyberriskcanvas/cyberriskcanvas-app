import { measureEvidenceDownloadHref, type MeasureEvidenceFile } from './measureEvidence';
import type { MeasureRelease, MeasureReleaseExportRow } from './measureReleasePdf';
import type { Prisma } from '@/generated/prisma/client';

export type MeasureReleaseBundleRow = MeasureReleaseExportRow & {
  diagramId: string;
  componentId: string;
  measureId: string;
  evidenceFiles: MeasureEvidenceFile[];
};

type EvidenceReference = Pick<MeasureReleaseBundleRow, 'diagramId' | 'diagramName' | 'componentId' | 'componentLabel' | 'measureId'> & {
  measureTitle: string;
  recordedName: string;
};

type BundleEvidence = {
  id: string;
  file: MeasureEvidenceFile | null;
  references: EvidenceReference[];
};

export const MAX_BUNDLE_EVIDENCE_MIB = 100;
const maxEvidenceBytes = MAX_BUNDLE_EVIDENCE_MIB * 1024 * 1024;

export class MeasureBundleLimitError extends Error {
  constructor(readonly limit: 'size' | 'count') {
    super(`Release evidence bundle exceeds its ${limit} limit`);
  }
}

export function collectBundleEvidence(rows: readonly MeasureReleaseBundleRow[]): BundleEvidence[] {
  const files = new Map<string, BundleEvidence>();
  for (const { diagramId, diagramName, componentId, componentLabel, measureId, title, evidenceFiles } of rows) {
    for (const file of evidenceFiles) {
      // Older snapshots can contain a stale ID on a different measure. Keep that reference marked unavailable.
      const key = file.available ? file.id : JSON.stringify([file.id, diagramId, componentId, measureId]);
      const entry = files.get(key) ?? { id: file.id, file: file.available ? file : null, references: [] };
      entry.references.push({ diagramId, diagramName, componentId, componentLabel, measureId, measureTitle: title, recordedName: file.name });
      files.set(key, entry);
    }
  }
  return [...files.values()];
}

export function bundleEvidencePath(index: number, name: string) {
  const safe = name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
  const extension = safe.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? '';
  const basename = (extension ? safe.slice(0, -extension.length) : safe).slice(0, 80).replace(/[. -]+$/g, '');
  return `evidence/${String(index + 1).padStart(3, '0')}-${basename || 'file'}${extension}`;
}

export async function buildMeasureReleaseBundle({
  projectId, versionId, release, releaseGate, releaseBasis, rows, renderPdf, csv, signal, onProgress,
}: {
  projectId: string;
  versionId: string;
  release: MeasureRelease;
  releaseGate?: Prisma.JsonObject | null;
  releaseBasis?: Prisma.JsonObject | null;
  rows: readonly MeasureReleaseBundleRow[];
  renderPdf: () => Promise<Uint8Array>;
  csv: string;
  signal: AbortSignal;
  onProgress: (processed: number, total: number) => void;
}) {
  const evidence = collectBundleEvidence(rows);
  const available = evidence.filter(({ file }) => file !== null);
  const documents = {
    measuresPdf: 'measures.pdf', measuresCsv: 'measures.csv',
    ...(releaseGate && { releaseGate: 'release-gate.json' }),
    ...(releaseBasis && { releaseBasis: 'release-basis.json' }),
  };
  // ZIP stores the entry count in 16 bits. Also reserve an entry for the manifest.
  const maxEvidenceFiles = 65535 - Object.keys(documents).length - 1;
  if (available.length > maxEvidenceFiles) throw new MeasureBundleLimitError('count');
  if (available.reduce((bytes, { file }) => bytes + (file?.size ?? 0), 0) > maxEvidenceBytes) {
    throw new MeasureBundleLimitError('size');
  }

  const [{ Zip, ZipPassThrough }, pdf] = await Promise.all([import('fflate'), renderPdf()]);
  signal.throwIfAborted();
  const parts: BlobPart[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    parts.push(new Uint8Array(chunk));
  });
  const encoder = new TextEncoder();
  function addDocument(name: string, data: Uint8Array) {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(data, true);
  }
  addDocument(documents.measuresPdf, pdf);
  addDocument(documents.measuresCsv, encoder.encode(csv));
  if (releaseGate && documents.releaseGate) {
    addDocument(documents.releaseGate, encoder.encode(JSON.stringify(releaseGate, null, 2) + '\n'));
  }
  if (releaseBasis && documents.releaseBasis) {
    addDocument(documents.releaseBasis, encoder.encode(JSON.stringify(releaseBasis, null, 2) + '\n'));
  }

  let bytes = 0;
  let processed = 0;
  const members: { id: string; path: string | null; status: 'included' | 'unavailable'; references: EvidenceReference[] }[] = [];
  for (const { id, file, references } of evidence) {
    let path: string | null = null;
    if (file) {
      onProgress(processed, available.length);
      const response = await fetch(measureEvidenceDownloadHref(projectId, id, versionId), { signal, cache: 'no-store' });
      if (response.status === 404) {
        await response.body?.cancel();
      } else {
        if (!response.ok || !response.body) {
          await response.body?.cancel();
          throw new Error(`Evidence download failed (${response.status})`);
        }
        path = bundleEvidencePath(processed, file.name);
        const entry = new ZipPassThrough(path);
        zip.add(entry);
        const reader = response.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > maxEvidenceBytes) {
              await reader.cancel();
              throw new MeasureBundleLimitError('size');
            }
            entry.push(value);
          }
          entry.push(new Uint8Array(0), true);
        } finally {
          reader.releaseLock();
        }
      }
      processed++;
    }
    members.push({ id, path, status: path === null ? 'unavailable' : 'included', references });
  }

  signal.throwIfAborted();
  const manifest = {
    formatVersion: 1,
    product: { id: projectId, name: release.projectName },
    release: { id: versionId, number: release.number, label: release.label, frozenAt: release.frozenAt?.toISOString() ?? null },
    documents,
    evidence: members,
  };
  addDocument('manifest.json', encoder.encode(JSON.stringify(manifest, null, 2) + '\n'));
  zip.end();
  return {
    blob: new Blob(parts, { type: 'application/zip' }),
    unavailable: members.filter(({ path }) => path === null).length,
  };
}
