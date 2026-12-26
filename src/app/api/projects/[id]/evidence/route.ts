import { type NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { assertProjectWriteAccess } from '@/lib/access';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import {
  resolveEvidencePath,
  MAX_EVIDENCE_SIZE,
  MAX_EVIDENCE_PER_MEASURE,
  EVIDENCE_ALLOWED_MIMES,
  sanitizeFilename,
} from '@/lib/documentsStorage';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

interface Params { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { id: projectId } = await params;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const diagramId = formData.get('diagramId');
  const measureId = formData.get('measureId');
  const file = formData.get('file');

  if (typeof diagramId !== 'string' || !diagramId.trim() || diagramId.length > 200) {
    return NextResponse.json({ error: 'Missing diagramId' }, { status: 400 });
  }
  if (typeof measureId !== 'string' || !measureId.trim() || measureId.length > 200) {
    return NextResponse.json({ error: 'Missing measureId' }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Missing file' }, { status: 400 });
  }

  try {
    await assertProjectWriteAccess(projectId, session.user.id);
  } catch {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }
  if (!await prisma.diagram.findFirst({ where: { id: diagramId, projectId, deletedAt: null }, select: { id: true } })) {
    return NextResponse.json({ error: 'Diagram not found' }, { status: 404 });
  }

  const mimeType = file.type || 'application/octet-stream';
  const ext = EVIDENCE_ALLOWED_MIMES[mimeType];
  if (!ext) {
    return NextResponse.json(
      { error: 'File type not allowed. Accepted: PDF, PNG, JPG, XLSX, TXT, XML' },
      { status: 400 },
    );
  }

  if (file.size > MAX_EVIDENCE_SIZE) {
    return NextResponse.json({ error: 'File exceeds 10 MB limit' }, { status: 413 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'File is empty' }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const displayName = sanitizeFilename(file.name || `evidence.${ext}`);
  const uuid = crypto.randomUUID();
  const storagePath = `${projectId}/${uuid}.${ext}`;
  const absPath = resolveEvidencePath(storagePath);
  let createdFile = false;
  let stored = false;
  try {
    // Write before acquiring the project row lock so disk I/O does not block concurrent releases.
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    const handle = await fs.open(absPath, 'wx', 0o640);
    createdFile = true;
    try { await handle.writeFile(bytes); }
    finally { await handle.close(); }

    const record = await withProjectReleaseLock(projectId, async (tx) => {
      const count = await tx.measureEvidence.count({ where: { projectId, diagramId, measureId, removedAt: null } });
      if (count >= MAX_EVIDENCE_PER_MEASURE) return null;
      return tx.measureEvidence.create({
        data: { projectId, diagramId, measureId, name: displayName, storagePath, mimeType, size: bytes.length },
        select: { id: true, name: true, size: true, mimeType: true, createdAt: true },
      });
    });
    if (!record) return NextResponse.json({ error: `Maximum of ${MAX_EVIDENCE_PER_MEASURE} files per measure reached` }, { status: 422 });
    stored = true;
    return NextResponse.json(record, { status: 201 });
  } finally {
    if (createdFile && !stored) await fs.rm(absPath, { force: true }).catch((error) => console.error('Evidence cleanup failed', error));
  }
}
