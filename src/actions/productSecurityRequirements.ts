'use server';

import { assertProjectAccess, assertProjectWriteAccess, assignableProjectMember } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { readFrozenCiTestRuns } from '@/lib/ciTestStatus';
import { readFrozenDiagramSnapshots, readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import { nextRequirementNumber, parseRequirementDraft, readSecurityRequirements, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { collectRequirementTests, requirementTestKey } from '@/utils/requirementVerification';
import { collectRequirementRiskReferences } from '@/utils/requirementRiskReferences';

type Result = { status: 'saved' | 'conflict'; requirements: ProductSecurityRequirement[] } |
  { status: 'invalid' | 'invalid-assignee' | 'version-changed' | 'links-changed' };

export async function getRequirementVerification(projectId: string, versionId: string) {
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [versions, selected] = await Promise.all([
    prisma.projectVersion.findMany({
      where: { projectId, status: { in: ['active', 'frozen'] } }, orderBy: { number: 'desc' },
      select: { id: true, number: true, label: true, status: true },
    }),
    prisma.projectVersion.findFirst({
      where: { id: versionId, projectId, status: { in: ['active', 'frozen'] } },
      select: { id: true, status: true, securityRequirements: true, frozenCiTestRuns: true },
    }),
  ]);
  if (!selected) return { versions, catalogue: null };
  const frozen = selected.status === 'frozen';
  const requirements = readSecurityRequirements(selected.securityRequirements);
  const evidenceIds = [...new Set(requirements.flatMap((entry) => entry.evidenceIds ?? []))];
  const [diagrams, ci, evidence] = await Promise.all([
    frozen ? readFrozenDiagramSnapshots(projectId, [versionId]) : readMeasureDiagrams([projectId]),
    frozen ? readFrozenCiTestRuns(selected.frozenCiTestRuns) : readCiTestRuns(projectId, versionId),
    frozen && evidenceIds.length === 0 ? [] : prisma.measureEvidence.findMany({
      where: {
        projectId, diagram: { projectId },
        ...(frozen ? { id: { in: evidenceIds } } : { removedAt: null }),
      },
      select: { id: true, name: true, diagramId: true, diagram: { select: { name: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
  ]);
  if (!frozen && !await prisma.projectVersion.findFirst({ where: { id: versionId, projectId, status: 'active' }, select: { id: true } })) {
    return { versions, catalogue: null };
  }
  const names = new Map(diagrams.map(({ id, name }) => [id, name]));
  return {
    versions,
    catalogue: {
      frozen, requirements, tests: collectRequirementTests(diagrams, ci),
      risks: collectRequirementRiskReferences(diagrams),
      evidence: evidence.map(({ id, name, diagramId, diagram }) => ({
        id, name, diagramName: names.get(diagramId) ?? diagram.name,
      })),
    },
  };
}

export async function saveProductSecurityRequirement(input: {
  projectId: string;
  versionId: string;
  expected: { id: string; revision: number } | null;
  draft: unknown;
}): Promise<Result> {
  if (!input || [input.projectId, input.versionId].some((id) => typeof id !== 'string' || !id || id.length > 200)) {
    return { status: 'invalid' };
  }
  const { projectId, versionId, expected } = input;
  const draft = parseRequirementDraft(input.draft);
  if (!draft || (expected !== null && (!expected || typeof expected.id !== 'string' ||
    expected.id.length > 200 || !Number.isSafeInteger(expected.revision) || expected.revision < 1))) {
    return { status: 'invalid' };
  }
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);

  return withProjectReleaseLock(projectId, async (tx): Promise<Result> => {
    // Serialize catalog edits with each other and with the freeze of this version.
    const [active] = await tx.$queryRaw<{ securityRequirements: unknown }[]>`
      SELECT "securityRequirements" FROM project_versions
      WHERE id = ${versionId} AND "projectId" = ${projectId} AND status = 'active' FOR UPDATE
    `;
    if (!active) return { status: 'version-changed' };
    const requirements = readSecurityRequirements(active.securityRequirements);
    const current = expected && requirements.find((requirement) => requirement.id === expected.id);
    if (expected && current?.revision !== expected.revision) return { status: 'conflict', requirements };
    const previousTests = new Set((current?.testLinks ?? []).map(requirementTestKey));
    const addedTests = (draft.testLinks ?? []).map(requirementTestKey).filter((key) => !previousTests.has(key));
    if (addedTests.length) {
      const diagrams = await readMeasureDiagrams([projectId]);
      const known = new Set(collectRequirementTests(diagrams, []).map(requirementTestKey));
      if (addedTests.some((key) => !known.has(key))) return { status: 'links-changed' };
    }
    const previousFiles = new Set(current?.evidenceIds ?? []);
    const addedFiles = (draft.evidenceIds ?? []).filter((id) => !previousFiles.has(id));
    if (addedFiles.length && await tx.measureEvidence.count({
      where: { id: { in: addedFiles }, projectId, diagram: { projectId }, removedAt: null },
    }) !== addedFiles.length) return { status: 'links-changed' };
    const ownerUserId = draft.ownerUserId === undefined ? current?.ownerUserId ?? null : draft.ownerUserId;
    let owner = ownerUserId ? current?.owner ?? '' : '';
    if (ownerUserId && ownerUserId !== current?.ownerUserId) {
      const assignee = await tx.user.findFirst({
        where: { ...assignableProjectMember(projectId), id: ownerUserId },
        select: { name: true, email: true },
      });
      if (!assignee) return { status: 'invalid-assignee' };
      owner = assignee.name || assignee.email;
    }
    const values = {
      ...draft, ownerUserId, owner,
      verificationMethod: draft.verificationMethod ?? current?.verificationMethod ?? '',
      implementationStatus: draft.implementationStatus ?? current?.implementationStatus ?? 'open',
    };
    const updated = current
      ? requirements.map((requirement) => requirement.id === current.id
        ? { ...current, ...values, revision: current.revision + 1 }
        : requirement)
      : [...requirements, { ...values, id: crypto.randomUUID(), number: nextRequirementNumber(requirements), revision: 1 }];
    await tx.projectVersion.update({
      where: { id: versionId },
      data: { securityRequirements: updated.map((requirement) => ({ ...requirement })) },
    });
    return { status: 'saved', requirements: updated };
  });
}
