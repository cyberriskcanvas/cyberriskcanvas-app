import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';

export {
  MAX_PDF_SIZE,
  MAX_DOCS_PER_PROJECT,
  MAX_EVIDENCE_SIZE,
  MAX_EVIDENCE_PER_MEASURE,
  EVIDENCE_ALLOWED_MIMES,
} from './uploadLimits';

const DEFAULT_DIR = process.env.NODE_ENV === 'production' ? '/data/documents' : path.join(process.cwd(), 'data', 'documents');
const DEFAULT_EVIDENCE_DIR = process.env.NODE_ENV === 'production' ? '/data/evidence' : path.join(process.cwd(), 'data', 'evidence');

export const DOCUMENTS_DIR = process.env.DOCUMENTS_DIR ?? DEFAULT_DIR;
export const EVIDENCE_DIR = process.env.EVIDENCE_DIR ?? DEFAULT_EVIDENCE_DIR;

/** Returns absolute path for a stored document given its storagePath. */
export function resolveStoragePath(storagePath: string): string {
  // storagePath is always "<projectId>/<uuid>.pdf" - no user input in it
  const abs = path.join(/*turbopackIgnore: true*/ DOCUMENTS_DIR, storagePath);
  // Extra guard: ensure the resolved path stays within DOCUMENTS_DIR
  if (!abs.startsWith(path.resolve(/*turbopackIgnore: true*/ DOCUMENTS_DIR) + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return abs;
}

/** Returns absolute path for a stored evidence file given its storagePath. */
export function resolveEvidencePath(storagePath: string): string {
  const abs = path.join(/*turbopackIgnore: true*/ EVIDENCE_DIR, storagePath);
  if (!abs.startsWith(path.resolve(/*turbopackIgnore: true*/ EVIDENCE_DIR) + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return abs;
}

/** Sanitize a user-supplied filename for safe display. Strips path chars. */
export function sanitizeFilename(raw: string): string {
  return raw
    .replace(/[/\\?%*:|"<>\x00-\x1f]/g, '_')
    .replace(/\.{2,}/g, '.')
    .slice(0, 200)
    .trim() || 'document.pdf';
}

export async function serveStoredFile(
  resolvePath: (storagePath: string) => string,
  storagePath: string,
  { filename, contentType, download, invalidPathError, notFoundError }: {
    filename: string;
    contentType: string;
    download: boolean;
    invalidPathError: string;
    notFoundError: string;
  },
): Promise<NextResponse> {
  let absPath: string;
  try {
    absPath = resolvePath(storagePath);
  } catch {
    return NextResponse.json({ error: invalidPathError }, { status: 500 });
  }
  let fileBuffer: Buffer;
  try {
    fileBuffer = await fs.readFile(absPath);
  } catch {
    return NextResponse.json({ error: notFoundError }, { status: 404 });
  }
  const encodedName = encodeURIComponent(sanitizeFilename(filename));
  const disposition = download
    ? `attachment; filename*=UTF-8''${encodedName}`
    : `inline; filename*=UTF-8''${encodedName}`;
  return new NextResponse(new Uint8Array(fileBuffer), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': disposition,
      'Content-Length': String(fileBuffer.length),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}

export async function unlinkStoredFile(absPath: string, label: string): Promise<void> {
  try {
    await fs.unlink(absPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`${label} cleanup failed`, error);
  }
}
