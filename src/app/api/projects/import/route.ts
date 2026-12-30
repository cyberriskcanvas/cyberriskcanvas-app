import { type NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/apiAuth';
import { audit } from '@/lib/audit';
import { ProjectTransferError } from '@/lib/projectArchive';
import { importProject } from '@/lib/projectTransfer';
import { maxProjectArchiveBytes } from '@/utils/projectTransfer';

async function readBody(req: NextRequest): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length')) > maxProjectArchiveBytes) throw new ProjectTransferError('too-large');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of req.body ?? []) {
    size += chunk.length;
    if (size > maxProjectArchiveBytes) throw new ProjectTransferError('too-large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Creates a new product from an exported archive, sent as the raw request body. */
export async function POST(req: NextRequest) {
  const authResult = await authenticateRequest(req);
  if (!authResult) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

  try {
    const result = await importProject(await readBody(req), authResult.userId);
    audit({ action: 'project.import', actorId: authResult.userId, targetType: 'project', targetId: result.projectId, details: { name: result.name } });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ProjectTransferError) {
      return NextResponse.json({ error: error.code, detail: error.message }, { status: error.code === 'too-large' ? 413 : 422 });
    }
    console.error('[project-import]', error);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
