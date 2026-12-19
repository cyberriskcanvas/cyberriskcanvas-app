'use server';

import type { Server } from 'socket.io';
import { assignableProjectMember } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import type { Risk } from '@/types';
import { applyRiskEdit, parseRiskEdit, riskEditValues } from '@/utils/riskAssessment';
import { hasRiskAcceptance } from '@/utils/riskPlanning';
import { linkableRequirements, readSecurityRequirements } from '@/utils/productSecurityRequirements';

type Result = { status: 'saved' | 'conflict'; risk: Risk } |
  { status: 'invalid' | 'invalid-assignee' | 'missing' | 'version-changed' | 'requirements-changed' };

export async function saveRiskAssessment(input: ComponentEditTarget & {
  riskId: string;
  expected: unknown;
  edit: unknown;
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.riskId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  )) return { status: 'invalid' };
  const edit = parseRiskEdit(input.edit);
  const expected = parseRiskEdit(input.expected);
  if (!edit || !expected) return { status: 'invalid' };

  const result = await editActiveComponent<Result>(input, async (data, user, catalogue, { tx, projectId }) => {
    const risks = data.risks;
    const current = risks?.find((risk) => risk.id === input.riskId);
    if (!risks || !current) return { result: { status: 'missing' } };
    const currentEdit = riskEditValues(current);
    // Older clients may omit fields that were added to the form later.
    const withCurrentFields = ({
      targetRisk = currentEdit.targetRisk, planning = currentEdit.planning, requirementIds = currentEdit.requirementIds, ...values
    }: typeof edit) => ({
      ...values, targetRisk, planning, requirementIds,
    });
    if (JSON.stringify(currentEdit) !== JSON.stringify(withCurrentFields(expected))) {
      return { result: { status: 'conflict', risk: current } };
    }

    const next = withCurrentFields(edit);
    if (next.planning.acceptanceExpiresOn && !hasRiskAcceptance(current)) return { result: { status: 'invalid' } };
    const existing = new Set(currentEdit.requirementIds);
    const linkable = new Set(linkableRequirements(readSecurityRequirements(catalogue), currentEdit.requirementIds).map(({ id }) => id));
    if (next.requirementIds.some((id) => !existing.has(id) && !linkable.has(id))) {
      return { result: { status: 'requirements-changed' } };
    }
    const { ownerUserId } = next.planning;
    let owner = current.owner;
    if (ownerUserId && ownerUserId !== currentEdit.planning.ownerUserId) {
      const assignee = await tx.user.findFirst({
        where: { ...assignableProjectMember(projectId), id: ownerUserId },
        select: { name: true, email: true },
      });
      if (!assignee) return { result: { status: 'invalid-assignee' } };
      owner = assignee.name || assignee.email;
    }
    const risk = applyRiskEdit(current, next, {
      assessedBy: user.name || user.email || user.id,
      assessedAt: new Date().toISOString(),
    }, owner);
    return {
      result: { status: 'saved', risk },
      patch: { risks: risks.map((entry) => entry.id === risk.id ? risk : entry) },
    };
  });

  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('risk-saved', {
      componentId: input.componentId, risk: result.risk,
    });
  }
  return result;
}
