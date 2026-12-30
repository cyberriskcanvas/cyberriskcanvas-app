import { type NextRequest, NextResponse } from 'next/server';
import { canAccessProject } from '@/lib/access';
import { authenticateRequest } from '@/lib/apiAuth';
import { audit } from '@/lib/audit';
import { ProjectTransferError } from '@/lib/projectArchive';
import { exportProject } from '@/lib/projectTransfer';

/** The working version of a product as one ZIP, for import into this or another installation. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await authenticateRequest(req);
  if (!authResult) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const { id: projectId } = await params;
  if (!await canAccessProject(projectId, authResult.userId)) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  try {
    const { name, archive, missingFiles } = await exportProject(projectId);
    audit({ action: 'project.export', actorId: authResult.userId, targetType: 'project', targetId: projectId, details: { size: archive.length, missingFiles: missingFiles.length } });
    const slug = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'project';
    return new NextResponse(new Uint8Array(archive), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${slug}.crc-project.zip"`,
        'Content-Length': String(archive.length),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof ProjectTransferError) return NextResponse.json({ error: error.code }, { status: 413 });
    console.error('[project-export]', error);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
