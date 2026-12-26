import { type NextRequest, NextResponse } from 'next/server';
import { authenticateCiToken } from '@/lib/apiAuth';
import { prisma } from '@/lib/db';
import { audit } from '@/lib/audit';
import { evaluateCiRelease, parseGateParams } from '@/lib/ciGateRun';
import { ActiveVersionChanged, freezeActiveVersionInTx } from '@/lib/freeze';
import { readReleaseDiagrams } from '@/lib/releaseDiagrams';
import { readProductCompliance } from '@/lib/releaseComplianceStore';
import { readReleaseGate } from '@/lib/releaseCompliance';
import { withProjectReleaseLock } from '@/lib/releaseLock';

export async function GET(req: NextRequest) {
  const ci = await authenticateCiToken(req);
  if (!ci) return NextResponse.json({ error: 'Invalid or missing CI token' }, { status: 401 });

  const version = new URL(req.url).searchParams.get('version') ?? '';
  const number = Number(version);
  if (!/^\d+$/.test(version) || number > 2147483647) {
    return NextResponse.json({ error: 'version must be a product version number' }, { status: 400 });
  }
  const release = await prisma.projectVersion.findFirst({
    where: { projectId: ci.projectId, number, status: 'frozen' },
    select: { label: true, frozenAt: true, complianceSnapshot: true },
  });
  const decision = readReleaseGate(release?.complianceSnapshot);
  if (!release || !decision) return NextResponse.json({ error: 'No recorded release gate decision for this version' }, { status: 404 });

  return NextResponse.json({
    projectId: ci.projectId, version: number, label: release.label, frozenAt: release.frozenAt, decision,
  });
}

/**
 * Release from the pipeline: when the gate passes, the active version is frozen
 * with ?label=<tag> and a new working version opens. 422 with the reasons when
 * the gate fails (nothing is frozen). A retried job with the same label is a no-op.
 */
export async function POST(req: NextRequest) {
  const ci = await authenticateCiToken(req);
  if (!ci) return NextResponse.json({ error: 'Invalid or missing CI token' }, { status: 401 });

  const q = new URL(req.url).searchParams;
  const label = (q.get('label') ?? '').trim().slice(0, 128);
  if (!label) return NextResponse.json({ error: 'label is required (e.g. the release tag)' }, { status: 400 });
  const params = parseGateParams(q);
  if ('error' in params) return NextResponse.json({ error: params.error }, { status: 400 });

  const token = await prisma.ciToken.findUnique({ where: { id: ci.tokenId }, select: { name: true } });
  const frozenByName = `CI (${token?.name ?? 'token'})`;
  const outcome = await withProjectReleaseLock(ci.projectId, async (tx) => {
    const already = await tx.projectVersion.findFirst({
      where: { projectId: ci.projectId, status: 'frozen', label },
      select: { number: true },
    });
    if (already) return { kind: 'already' as const, version: already.number };

    const active = await tx.projectVersion.findFirst({
      where: { projectId: ci.projectId, status: 'active' },
      orderBy: { number: 'desc' },
      select: { id: true, number: true, status: true },
    });
    if (!active) return { kind: 'missing' as const };

    const [releaseDiagrams, complianceSnapshot] = params.checkModel
      ? await Promise.all([readReleaseDiagrams(ci.projectId, tx), readProductCompliance(ci.projectId, tx)])
      : [];
    const { result, decision, details, ciTestRuns } = await evaluateCiRelease(
      ci.projectId, active, params, releaseDiagrams, complianceSnapshot, tx,
    );
    if (!decision) return { kind: 'blocked' as const, result, version: active.number };

    const frozen = await freezeActiveVersionInTx(tx, {
      projectId: ci.projectId,
      label,
      frozenByName,
      expectedVersionId: active.id,
      releaseDiagrams,
      complianceSnapshot,
      releaseGate: decision,
      releaseGateDetails: details,
      ciTestRuns,
    });
    return { kind: 'frozen' as const, activeId: active.id, ...frozen };
  }).catch((error: unknown) => {
    if (error instanceof ActiveVersionChanged) return { kind: 'conflict' as const };
    throw error;
  });

  if (outcome.kind === 'already') return NextResponse.json({ released: true, alreadyReleased: true, version: outcome.version });
  if (outcome.kind === 'missing') return NextResponse.json({ error: 'No active version' }, { status: 404 });
  if (outcome.kind === 'blocked') return NextResponse.json({ released: false, ...outcome.result, version: outcome.version }, { status: 422 });
  if (outcome.kind === 'conflict') {
    const released = await prisma.projectVersion.findFirst({
      where: { projectId: ci.projectId, status: 'frozen', label },
      select: { number: true },
    });
    if (released) return NextResponse.json({ released: true, alreadyReleased: true, version: released.number });
    return NextResponse.json({ error: 'The active version changed. Verify the next release before retrying.' }, { status: 409 });
  }

  audit({
    action: 'version.freeze',
    targetType: 'version',
    targetId: outcome.activeId,
    details: { projectId: ci.projectId, number: outcome.frozenNumber, label, frozenByName, via: 'ci' },
  });

  return NextResponse.json({ released: true, version: outcome.frozenNumber, label, newVersion: outcome.nextVersion.number });
}
