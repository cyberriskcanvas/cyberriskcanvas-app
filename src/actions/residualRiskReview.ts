'use server';

import { assertDiagramAccess, assignableProjectMember, canWriteProject } from '@/lib/access';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { presentMeasureReview } from '@/lib/measureReviews';
import { readBufferedDiagramPatches } from '@/lib/redis';
import { independentResidualReviewer, residualReviewBasis, residualReviewSelect } from '@/lib/residualRiskReviews';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode, Risk } from '@/types';
import { measureReviewStatus, parseMeasureReviewDecision } from '@/utils/measureReview';
import { readRiskDecisionEvidence } from '@/utils/riskDecisionEvidence';

type Target = ComponentEditTarget & { riskId: string };
type Result = 'saved' | 'stale' | 'not-ready' | 'no-reviewer' | 'forbidden' | 'invalid' | 'missing' | 'version-changed';
type Command = { type: 'request'; basis: string } | { type: 'decide'; id: string; decision: string; note: string };

function parseTarget(value: Target): Target | null {
  if (!value) return null;
  const { diagramId, versionId, componentId, riskId } = value;
  return [diagramId, versionId, componentId, riskId].every((id) =>
    typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('\0'))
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
    select: { userId: true },
  });
  return memberships.map(({ userId }) => userId);
}

export async function getResidualRiskReview(input: Target) {
  const target = parseTarget(input);
  if (!target) return null;
  const { user } = await requireSession();
  await assertDiagramAccess(target.diagramId, user.id);
  const [diagram, pending] = await Promise.all([
    prisma.diagram.findUnique({ where: { id: target.diagramId, deletedAt: null }, select: { projectId: true, nodes: true } }),
    readBufferedDiagramPatches([target.diagramId]),
  ]);
  const nodes = pending.get(target.diagramId)?.nodes ?? diagram?.nodes;
  if (!diagram || !Array.isArray(nodes)) return null;
  const risk = (nodes as DiagramNode[]).find((node) => node?.id === target.componentId)?.data?.risks?.find(({ id }) => id === target.riskId);
  if (!risk) return null;
  const { projectId } = diagram;
  const version = await prisma.projectVersion.findUnique({
    where: { id: target.versionId, projectId, status: 'active' }, select: { id: true },
  });
  if (!version) return null;
  const [context, latest, writer, leads] = await Promise.all([
    currentBasis(prisma, projectId, risk),
    prisma.residualRiskReview.findFirst({ where: { projectId, ...target }, orderBy: { attempt: 'desc' }, select: residualReviewSelect }),
    canWriteProject(projectId, user.id),
    projectLeads(prisma, projectId),
  ]);
  const status = measureReviewStatus(latest, context.basis);
  const ready = context.assessed && !context.missingEvidence;
  const requestable = status === 'none' || status === 'stale';
  const reviewerAvailable = leads.some((lead) => independentResidualReviewer(lead, user.id, risk));
  return {
    ...context, status, projectId, entry: latest ? presentMeasureReview(latest) : null,
    canRequest: writer && ready && requestable && reviewerAvailable,
    canDecide: writer && ready && status === 'pending' && !!latest && leads.includes(user.id) &&
      independentResidualReviewer(user.id, latest.requesterId, risk),
    needsReviewer: writer && ready && requestable && !reviewerAvailable,
    assessment: risk.residualRisk,
  };
}

export async function saveResidualRiskReview(input: Target, command: Command): Promise<Result> {
  const target = parseTarget(input);
  if (!target || !command || (command.type !== 'request' && command.type !== 'decide')) return 'invalid';
  const decision = command.type === 'decide' ? parseMeasureReviewDecision(command.decision, command.note) : null;
  if (command.type === 'request' ? typeof command.basis !== 'string' || !/^[a-f0-9]{64}$/.test(command.basis)
    : !decision || typeof command.id !== 'string' || !command.id || command.id.length > 200 || command.id.includes('\0')) return 'invalid';

  const result = await editActiveComponent<Result>(target, async (data, user, _catalogue, { tx, projectId }) => {
    const risk = data.risks?.find(({ id }) => id === target.riskId);
    if (!risk) return { result: 'missing' };
    const actor = await tx.user.findFirst({
      where: { ...assignableProjectMember(projectId), id: user.id }, select: { name: true, email: true },
    });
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
      if (!leads.some((lead) => independentResidualReviewer(lead, user.id, risk))) return { result: 'no-reviewer' };
      await tx.residualRiskReview.create({
        data: { ...where, basis, attempt: (latest?.attempt ?? 0) + 1, requesterId: user.id, requesterName: actorName },
      });
      return { result: 'saved' };
    }

    if (!decision || !latest || latest.id !== command.id || latest.basis !== basis) return { result: 'stale' };
    if (!leads.includes(user.id) || !independentResidualReviewer(user.id, latest.requesterId, risk)) return { result: 'forbidden' };
    if (latest.decision) return { result: latest.reviewerId === user.id && latest.decision === decision.decision &&
      latest.note === decision.note ? 'saved' : 'stale' };
    await tx.residualRiskReview.update({
      where: { id: latest.id }, data: { ...decision, reviewerId: user.id, reviewerName: actorName, decidedAt: new Date() },
    });
    return { result: 'saved' };
  }, { lockProject: true });
  return typeof result === 'string' ? result : result.status;
}
