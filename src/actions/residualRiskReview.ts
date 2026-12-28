'use server';

import { assertDiagramAccess, canWriteProject, findProjectAssignee } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { presentMeasureReview } from '@/lib/measureReviews';
import { isVersionActive, readWorkingDiagram } from '@/lib/releaseDiagrams';
import { independentResidualReviewer, residualReviewBasis, residualReviewSelect } from '@/lib/residualRiskReviews';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode, Risk } from '@/types';
import { isComponentNode } from '@/utils/diagramNodes';
import { measureReviewStatus, parseMeasureReviewDecision } from '@/utils/measureReview';
import { readRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';
import { isRecordId, isSha256Hex } from '@/utils/validation';

type Target = ComponentEditTarget & { riskId: string };
type Result = 'saved' | 'stale' | 'not-ready' | 'no-reviewer' | 'forbidden' | 'invalid' | 'missing' | 'version-changed';
type Command = { type: 'request'; basis: string } | { type: 'decide'; id: string; decision: string; note: string };

function parseTarget(value: Target): Target | null {
  if (!value) return null;
  const { diagramId, versionId, componentId, riskId } = value;
  return [diagramId, versionId, componentId, riskId].every((id) => isRecordId(id))
    ? { diagramId, versionId, componentId, riskId } : null;
}

async function currentBasis(db: Prisma.TransactionClient, projectId: string, risk: Risk) {
  const ids = readRiskDecisionEvidence(risk).residual;
  const files = ids.length ? await db.measureEvidence.findMany({
    where: { projectId, id: { in: ids }, removedAt: null, diagram: { projectId } },
    select: { id: true, name: true },
  }) : [];
  return { ...residualReviewBasis(risk, new Set(files.map(({ id }) => id))), files };
}

async function projectLeads(db: Prisma.TransactionClient, projectId: string) {
  const memberships = await db.teamMember.findMany({
    where: { role: 'lead', team: { type: 'product', projects: { some: { id: projectId } } } },
    select: { userId: true, user: { select: { name: true, email: true } } },
  });
  return memberships.map(({ userId, user }) => ({ id: userId, identifiers: [user.name, user.email] }));
}

export async function getResidualRiskReview(input: Target) {
  const target = parseTarget(input);
  if (!target) return null;
  const { user } = await requireSession();
  const projectId = await assertDiagramAccess(target.diagramId, user.id);
  const diagram = await readWorkingDiagram(target.diagramId);
  const nodes = diagram?.nodes;
  if (!diagram || !Array.isArray(nodes)) return null;
  const component = (nodes as DiagramNode[]).find((node) => isComponentNode(node) && node.id === target.componentId);
  const risk = component?.data.risks?.find(({ id }) => id === target.riskId);
  if (!risk) return null;
  if (!await isVersionActive(projectId, target.versionId)) return null;
  const [context, latest, writer, leads] = await Promise.all([
    currentBasis(prisma, projectId, risk),
    prisma.residualRiskReview.findFirst({ where: { projectId, ...target }, orderBy: { attempt: 'desc' }, select: residualReviewSelect }),
    canWriteProject(projectId, user.id),
    projectLeads(prisma, projectId),
  ]);
  if (!await isVersionActive(projectId, target.versionId)) return null;
  const status = measureReviewStatus(latest, context.basis);
  const ready = context.assessed && !context.missingEvidence;
  const requestable = status === 'none' || status === 'stale';
  const requesterForCheck = status === 'pending' && latest ? latest.requesterId : user.id;
  const reviewerAvailable = leads.some((lead) => independentResidualReviewer(lead.id, requesterForCheck, risk, lead.identifiers));
  const actorLead = leads.find((lead) => lead.id === user.id);
  return {
    ...context, status, projectId, entry: latest ? presentMeasureReview(latest) : null,
    canRequest: writer && ready && requestable && reviewerAvailable,
    canDecide: writer && ready && status === 'pending' && !!latest && !!actorLead &&
      independentResidualReviewer(user.id, latest.requesterId, risk, actorLead.identifiers),
    needsReviewer: writer && ready && (requestable || status === 'pending') && !reviewerAvailable,
    assessment: risk.residualRisk,
  };
}

export async function saveResidualRiskReview(input: Target, command: Command): Promise<Result> {
  const target = parseTarget(input);
  if (!target || !command || (command.type !== 'request' && command.type !== 'decide')) return 'invalid';
  const decision = command.type === 'decide' ? parseMeasureReviewDecision(command.decision, command.note) : null;
  if (command.type === 'request' ? !isSha256Hex(command.basis) : !decision || !isRecordId(command.id)) return 'invalid';

  const result = await editActiveComponent<Result>(target, async (data, user, _catalogue, { tx, projectId }) => {
    const risk = data.risks?.find(({ id }) => id === target.riskId);
    if (!risk) return { result: 'missing' };
    const actor = await findProjectAssignee(projectId, user.id, tx);
    if (!actor) return { result: 'forbidden' };

    const { basis, assessed, missingEvidence } = await currentBasis(tx, projectId, risk);
    if (!assessed || missingEvidence) return { result: 'not-ready' };
    const where = { projectId, ...target };
    const latest = await tx.residualRiskReview.findFirst({ where, orderBy: { attempt: 'desc' }, select: residualReviewSelect });
    const leads = await projectLeads(tx, projectId);
    const actorName = actor.name || actor.email;
    if (command.type === 'request') {
      if (command.basis !== basis) return { result: 'stale' };
      if (latest?.basis === basis) return { result: 'saved' };
      if (!leads.some((lead) => independentResidualReviewer(lead.id, user.id, risk, lead.identifiers))) return { result: 'no-reviewer' };
      await tx.residualRiskReview.create({
        data: { ...where, basis, attempt: (latest?.attempt ?? 0) + 1, requesterId: user.id, requesterName: actorName },
      });
      return { result: 'saved' };
    }

    if (!decision || !latest || latest.id !== command.id || latest.basis !== basis) return { result: 'stale' };
    const actorLead = leads.find((lead) => lead.id === user.id);
    if (!actorLead || !independentResidualReviewer(user.id, latest.requesterId, risk, actorLead.identifiers)) return { result: 'forbidden' };
    if (latest.decision) return { result: latest.reviewerId === user.id && latest.decision === decision.decision &&
      latest.note === decision.note ? 'saved' : 'stale' };
    await tx.residualRiskReview.update({
      where: { id: latest.id }, data: { ...decision, reviewerId: user.id, reviewerName: actorName, decidedAt: new Date() },
    });
    return { result: 'saved' };
  });
  return typeof result === 'string' ? result : result.status;
}
