import { type NextRequest, NextResponse } from 'next/server';
import { authenticateCiToken } from '@/lib/apiAuth';
import { prisma } from '@/lib/db';
import { audit } from '@/lib/audit';
import { evaluateCiRelease, parseGateParams } from '@/lib/ciGateRun';
import { ActiveVersionChanged, freezeActiveVersion } from '@/lib/freeze';
import { readReleaseDiagrams } from '@/lib/releaseDiagrams';
import { readProductCompliance } from '@/lib/releaseComplianceStore';
import { readReleaseGate } from '@/lib/releaseCompliance';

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

  const active = await prisma.projectVersion.findFirst({ where: { projectId: ci.projectId, status: 'active' }, orderBy: { number: 'desc' }, select: { id: true, number: true, status: true } });
  const findReleased = () => prisma.projectVersion.findFirst({
    where: { projectId: ci.projectId, status: 'frozen', label },
    select: { number: true },
  });
  const already = await findReleased();
  if (already) return NextResponse.json({ released: true, alreadyReleased: true, version: already.number });

  if (!active) return NextResponse.json({ error: 'No active version' }, { status: 404 });

  const token = await prisma.ciToken.findUnique({ where: { id: ci.tokenId }, select: { name: true } });
  const frozenByName = `CI (${token?.name ?? 'token'})`;
  const [releaseDiagrams, complianceSnapshot] = params.checkModel
    ? await Promise.all([readReleaseDiagrams(ci.projectId), readProductCompliance(ci.projectId)])
    : [];
  const { result, decision, details } = await evaluateCiRelease(ci.projectId, active, params, releaseDiagrams, complianceSnapshot);
  if (!decision) return NextResponse.json({ released: false, ...result, version: active.number }, { status: 422 });

  const frozen = await freezeActiveVersion({
    projectId: ci.projectId, label, frozenByName, expectedVersionId: active.id,
    releaseDiagrams, complianceSnapshot, releaseGate: decision, releaseGateDetails: details,
  }).catch((error: unknown) => {
    if (!(error instanceof ActiveVersionChanged)) throw error;
    return null;
  });
  if (!frozen) {
    const released = await findReleased();
    if (released) return NextResponse.json({ released: true, alreadyReleased: true, version: released.number });
    return NextResponse.json({ error: 'The active version changed. Verify the next release before retrying.' }, { status: 409 });
  }
  const { frozenNumber, nextVersion } = frozen;

  audit({
    action: 'version.freeze',
    targetType: 'version',
    targetId: active.id,
    details: { projectId: ci.projectId, number: frozenNumber, label, frozenByName, via: 'ci' },
  });

  return NextResponse.json({ released: true, version: frozenNumber, label, newVersion: nextVersion.number });
}
