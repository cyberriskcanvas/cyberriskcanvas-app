'use server';

import type { Server } from 'socket.io';
import { assignableProjectMember } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import type { Measure, Risk } from '@/types';
import { applyRiskEdit, parseRiskEdit, parseRiskMeasureDraft, riskEditValues } from '@/utils/riskAssessment';
import { hasRiskAcceptance } from '@/utils/riskPlanning';
import { readRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
import { linkableRequirements, readSecurityRequirements } from '@/utils/productSecurityRequirements';

type Result = { status: 'saved'; risk: Risk; measure?: Measure } | { status: 'conflict'; risk: Risk } |
  { status: 'invalid' | 'invalid-assignee' | 'missing' | 'version-changed' | 'requirements-changed' | 'assets-changed' | 'evidence-changed' };

export async function saveRiskAssessment(input: ComponentEditTarget & {
  riskId: string;
  expected: unknown;
  edit: unknown;
  newMeasure?: unknown;
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.riskId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  )) return { status: 'invalid' };
  const edit = parseRiskEdit(input.edit);
  const expected = parseRiskEdit(input.expected);
  const draft = parseRiskMeasureDraft(input.newMeasure);
  if (!edit || !expected || (input.newMeasure != null && !draft)) return { status: 'invalid' };

  const result = await editActiveComponent<Result>(input, async (data, user, catalogue, { tx, projectId }) => {
    const risks = data.risks;
    const current = risks?.find((risk) => risk.id === input.riskId);
    if (!risks || !current) return { result: { status: 'missing' } };
    const measures = data.measures ?? [];
    const existingMeasure = draft && measures.find(({ id }) => id === draft.id);
    if (existingMeasure) {
      // The form keeps the same ID when retrying a request with an uncertain outcome.
      if (existingMeasure.riskCreationRevision && existingMeasure.riskId === current.id) {
        return { result: { status: 'saved', risk: current, measure: existingMeasure } };
      }
      return { result: { status: 'conflict', risk: current } };
    }
    const currentEdit = riskEditValues(current);
    // Older clients may omit fields that were added to the form later.
    const withCurrentFields = ({
      targetRisk = currentEdit.targetRisk, planning = currentEdit.planning, requirementIds = currentEdit.requirementIds,
      assetIds = currentEdit.assetIds, decisionEvidence = currentEdit.decisionEvidence, ...values
    }: typeof edit) => ({
      ...values, targetRisk, planning, requirementIds, assetIds, decisionEvidence,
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
    const assets = new Set([...(data.assets ?? []).filter((asset) => !asset.draft).map(({ id }) => id), ...currentEdit.assetIds]);
    if (next.assetIds.some((id) => !assets.has(id))) return { result: { status: 'assets-changed' } };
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
      assessedByUserId: user.id,
      assessedAt: new Date().toISOString(),
    }, owner);
    const evidence = readRiskDecisionEvidence(risk);
    const added = new Set([
      ...evidence.residual.filter((id) => !currentEdit.decisionEvidence.residual.includes(id)),
      ...evidence.acceptance.filter((id) => !currentEdit.decisionEvidence.acceptance.includes(id)),
    ]);
    if (added.size > 0 && await tx.measureEvidence.count({
      where: { id: { in: [...added] }, projectId, diagram: { projectId }, removedAt: null },
    }) !== added.size) return { result: { status: 'evidence-changed' } };
    const measure: Measure | undefined = draft ? {
      ...draft, status: 'open', riskId: risk.id, riskCreationRevision: (data.riskMeasureRevision ?? 0) + 1,
    } : undefined;
    return {
      result: { status: 'saved', risk, ...(measure && { measure }) },
      patch: {
        risks: risks.map((entry) => entry.id === risk.id ? risk : entry),
        ...(measure && { measures: [...measures, measure], riskMeasureRevision: measure.riskCreationRevision }),
      },
    };
  });

  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('risk-saved', {
      componentId: input.componentId, risk: result.risk, measure: result.measure,
    });
  }
  return result;
}
