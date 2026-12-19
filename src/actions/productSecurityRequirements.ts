'use server';

import { assertProjectWriteAccess, assignableProjectMember } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { nextRequirementNumber, parseRequirementDraft, readSecurityRequirements, type ProductSecurityRequirement } from '@/utils/productSecurityRequirements';

type Result = { status: 'saved' | 'conflict'; requirements: ProductSecurityRequirement[] } |
  { status: 'invalid' | 'invalid-assignee' | 'version-changed' };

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

  return prisma.$transaction(async (tx): Promise<Result> => {
    // Serialize catalog edits with each other and with the freeze of this version.
    const [active] = await tx.$queryRaw<{ securityRequirements: unknown }[]>`
      SELECT "securityRequirements" FROM project_versions
      WHERE id = ${versionId} AND "projectId" = ${projectId} AND status = 'active' FOR UPDATE
    `;
    if (!active) return { status: 'version-changed' };
    const requirements = readSecurityRequirements(active.securityRequirements);
    const current = expected && requirements.find((requirement) => requirement.id === expected.id);
    if (expected && current?.revision !== expected.revision) return { status: 'conflict', requirements };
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
