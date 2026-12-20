export type ArchiveOriginal<Reference> = {
  id: string;
  file: { name: string; size: number | null; href: string } | null;
  references: Reference[];
};

export const MAX_BUNDLE_EVIDENCE_MIB = 100;
const maxEvidenceBytes = MAX_BUNDLE_EVIDENCE_MIB * 1024 * 1024;

export class ReleaseArchiveLimitError extends Error {
  constructor(readonly limit: 'size' | 'count') {
    super(`Release evidence bundle exceeds its ${limit} limit`);
  }
}

export function bundleEvidencePath(index: number, name: string) {
  const safe = name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
  const extension = safe.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? '';
  const basename = (extension ? safe.slice(0, -extension.length) : safe).slice(0, 80).replace(/[. -]+$/g, '');
  return `evidence/${String(index + 1).padStart(3, '0')}-${basename || 'file'}${extension}`;
}

export async function buildReleaseArchive<Reference>({
  originals, documentCount, makeDocuments, signal, onProgress,
}: {
  originals: readonly ArchiveOriginal<Reference>[];
  documentCount: number;
  makeDocuments: (evidence: { id: string; path: string | null; status: 'included' | 'unavailable'; references: Reference[] }[]) =>
    Promise<Record<string, string | Uint8Array>>;
  signal: AbortSignal;
  onProgress: (processed: number, total: number) => void;
}) {
  const available = originals.filter(({ file }) => file !== null);
  if (available.length + documentCount > 65535) throw new ReleaseArchiveLimitError('count');
  if (available.reduce((bytes, { file }) => bytes + (file?.size ?? 0), 0) > maxEvidenceBytes) {
    throw new ReleaseArchiveLimitError('size');
  }

  const { Zip, ZipPassThrough } = await import('fflate');
  signal.throwIfAborted();
  const parts: BlobPart[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    parts.push(new Uint8Array(chunk));
  });
  let bytes = 0;
  let processed = 0;
  const members: { id: string; path: string | null; status: 'included' | 'unavailable'; references: Reference[] }[] = [];
  for (const { id, file, references } of originals) {
    let path: string | null = null;
    if (file) {
      onProgress(processed, available.length);
      const response = await fetch(file.href, { signal, cache: 'no-store' });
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
              throw new ReleaseArchiveLimitError('size');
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
  const documents = await makeDocuments(members);
  signal.throwIfAborted();
  const encoder = new TextEncoder();
  for (const [name, data] of Object.entries(documents)) {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(typeof data === 'string' ? encoder.encode(data) : data, true);
  }
  zip.end();
  return {
    blob: new Blob(parts, { type: 'application/zip' }),
    unavailable: members.filter(({ path }) => path === null).length,
  };
}

export const releaseJson = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
