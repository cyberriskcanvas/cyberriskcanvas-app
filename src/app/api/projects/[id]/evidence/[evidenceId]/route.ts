import { type NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { canAccessProject, assertProjectWriteAccess } from '@/lib/access';
import { resolveEvidencePath, sanitizeFilename } from '@/lib/documentsStorage';
import { audit } from '@/lib/audit';
import { hasReleasedEvidence } from '@/lib/releasedEvidence';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import fs from 'fs/promises';

const MIME_CONTENT_TYPES: Record<string, string> = {
  'application/pdf': 'application/pdf',
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain': 'text/plain; charset=utf-8',
  'text/xml': 'text/xml; charset=utf-8',
  'application/xml': 'application/xml',
};

interface Params { params: Promise<{ id: string; evidenceId: string }> }

export async function GET(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { id: projectId, evidenceId } = await params;
  const versionId = req.nextUrl.searchParams.get('version') ?? undefined;
  if (versionId !== undefined && (!versionId || versionId.length > 200)) {
    return NextResponse.json({ error: 'Invalid version' }, { status: 400 });
  }

  const record = await prisma.measureEvidence.findFirst({
    where: { id: evidenceId, projectId, diagram: { projectId } },
    select: { id: true, name: true, storagePath: true, mimeType: true, projectId: true, diagramId: true, measureId: true, removedAt: true },
  });

  if (!record) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  const hasAccess = await canAccessProject(record.projectId, session.user.id);
  if (!hasAccess) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }
  const available = versionId === undefined ? !record.removedAt : await hasReleasedEvidence(prisma, record, versionId);
  if (!available) return NextResponse.json({ error: 'File not found' }, { status: 404 });

  let absPath: string;
  try {
    absPath = resolveEvidencePath(record.storagePath);
  } catch {
    return NextResponse.json({ error: 'Invalid file path' }, { status: 500 });
  }

  let fileBuffer: Buffer;
  try {
    fileBuffer = await fs.readFile(absPath);
  } catch {
    return NextResponse.json({ error: 'File not found on server' }, { status: 404 });
  }

  const contentType = MIME_CONTENT_TYPES[record.mimeType] ?? 'application/octet-stream';
  const encodedName = encodeURIComponent(sanitizeFilename(record.name));
  const isDownload = req.nextUrl.searchParams.get('download') === '1';
  const disposition = isDownload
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

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { id: projectId, evidenceId } = await params;
  try {
    await assertProjectWriteAccess(projectId, session.user.id);
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  const result = await withProjectReleaseLock(projectId, async (tx) => {
    const record = await tx.measureEvidence.findFirst({
      where: { id: evidenceId, projectId, diagram: { projectId } },
      select: { id: true, name: true, storagePath: true, projectId: true, diagramId: true, measureId: true, removedAt: true },
    });
    if (!record) return null;
    if (record.removedAt) return { record, retained: true, changed: false };
    const retained = await hasReleasedEvidence(tx, record);
    if (retained) await tx.measureEvidence.update({ where: { id: evidenceId }, data: { removedAt: new Date() } });
    else await tx.measureEvidence.delete({ where: { id: evidenceId } });
    return { record, retained, changed: true };
  });
  if (!result) return new NextResponse(null, { status: 204 });
  const { record, retained, changed } = result;

  if (changed) audit({
    action: 'evidence.delete',
    actorId: session.user.id,
    actorEmail: session.user.email,
    targetType: 'evidence',
    targetId: evidenceId,
    details: { projectId, name: record.name, retained },
  });

  if (!retained) {
    try {
      await fs.unlink(resolveEvidencePath(record.storagePath));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Evidence cleanup failed', error);
    }
  }

  return new NextResponse(null, { status: 204 });
}
