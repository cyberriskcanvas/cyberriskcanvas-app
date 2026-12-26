'use server';

import { assertProjectAccess, assertProjectWriteAccess, canWriteProject, findProjectAssignee } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { readCiTestRuns } from '@/lib/ciTestRuns';
import { readFrozenCiTestRuns } from '@/lib/ciTestStatus';
import { prisma } from '@/lib/db';
import { measureReviewBasis, measureReviewOrder, measureReviewPageSize, measureReviewSelect, presentMeasureReview } from '@/lib/measureReviews';
import { isVersionActive, readWorkingDiagram } from '@/lib/releaseDiagrams';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import { readLockedWorkingDiagram } from '@/lib/workingDiagramEdit';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramNode } from '@/types';
import { isComponentNode } from '@/utils/diagramNodes';
import { measureEvidenceFiles } from '@/utils/measureEvidence';
import {
  isIndependentMeasureReviewer, measureReviewStatus, parseMeasureReviewDecision, readMeasureReviewTarget,
  type MeasureReviewState, type MeasureReviewTarget,
} from '@/utils/measureReview';
import { getMeasureVerification } from '@/utils/measureVerification';
import { hasLinkedCiTests } from '@/utils/measureWorklist';
import { isRecordId, isSha256Hex } from '@/utils/validation';

async function findReviewContext(db: Prisma.TransactionClient, target: MeasureReviewTarget, writing = false) {
  const { projectId, versionId, diagramId, componentId, measureId } = target;
  const version = await db.projectVersion.findUnique({
    where: { id: versionId, projectId }, select: { status: true, frozenCiTestRuns: true },
  });
  if (!version || (version.status !== 'active' && (writing || version.status !== 'frozen'))) return null;
  const frozen = version.status === 'frozen';
  const nodes = frozen ? (await db.diagramVersion.findFirst({
    where: { projectVersionId: versionId, diagramId, diagram: { projectId } },
    select: { nodes: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  }))?.nodes : (writing ? await readLockedWorkingDiagram(db, { projectId, diagramId }) : await readWorkingDiagram(diagramId, projectId, db))?.nodes;
  if (!Array.isArray(nodes)) return null;
  const component = (nodes as DiagramNode[]).find((node) => node?.id === componentId && isComponentNode(node));
  const measure = Array.isArray(component?.data?.measures) ? component.data.measures.find((item) => item?.id === measureId) : undefined;
  if (!measure) return null;
  const tests = component?.data.securityTests ?? [];
  const ids = (measure.evidenceFiles ?? []).map(({ id }) => id);
  const [ci, evidence] = await Promise.all([
    frozen ? readFrozenCiTestRuns(version.frozenCiTestRuns)
      : hasLinkedCiTests([{ measure, tests }]) ? readCiTestRuns(projectId, versionId, db) : [],
    ids.length ? db.measureEvidence.findMany({
      where: { id: { in: ids }, projectId, diagramId, measureId },
      select: { id: true, name: true, diagramId: true, measureId: true, removedAt: true, size: true },
    }) : [],
  ]);
  const result = getMeasureVerification(measure, tests, ci);
  const files = measureEvidenceFiles(measure, diagramId, new Map(evidence.map((entry) => [entry.id, entry])), frozen);
  return {
    ...measureReviewBasis(measure, tests, result.status, result.tests, files), frozen,
    facts: { title: measure.title, description: measure.description, verification: result.status, verificationTests: result.tests, evidenceFiles: files },
  };
}

async function reviewLeads(db: Prisma.TransactionClient, projectId: string) {
  const leads = await db.teamMember.findMany({
    where: { role: 'lead', team: { type: 'product', projects: { some: { id: projectId } } } }, select: { userId: true },
  });
  return leads.map(({ userId }) => userId);
}

export async function getMeasureReview(target: MeasureReviewTarget, before?: number): Promise<MeasureReviewState | null> {
  const where = readMeasureReviewTarget(target);
  if (!where || (before !== undefined && (!Number.isSafeInteger(before) || before < 1 || before > 2147483647))) return null;
  const { user } = await requireSession();
  await assertProjectAccess(where.projectId, user.id);
  const context = await findReviewContext(prisma, where);
  if (!context) return null;
  const [records, current, writer, leads] = await Promise.all([
    prisma.measureReview.findMany({
      where: { ...where, ...(before !== undefined && { attempt: { lt: before } }) },
      select: measureReviewSelect, orderBy: measureReviewOrder, take: measureReviewPageSize + 1,
    }),
    before !== undefined ? prisma.measureReview.findFirst({ where, select: measureReviewSelect, orderBy: measureReviewOrder }) : null,
    !context.frozen && canWriteProject(where.projectId, user.id),
    !context.frozen ? reviewLeads(prisma, where.projectId) : [],
  ]);
  if (!context.frozen && !await isVersionActive(where.projectId, where.versionId)) return null;
  const latest = before === undefined ? records[0] : current;
  const { basis, ready, plan, evidenceLink } = context;
  const status = measureReviewStatus(latest, basis);
  const requester = status === 'pending' && latest ? latest.requesterId : user.id;
  const availableLead = leads.some((lead) => isIndependentMeasureReviewer(lead, requester, plan.ownerUserId, plan.deputy?.userId));
  const entries = records.slice(0, measureReviewPageSize).map(presentMeasureReview);
  return {
    status, basis, ready, evidenceLink, entries, facts: context.facts,
    next: records.length > measureReviewPageSize ? entries.at(-1)?.attempt ?? null : null,
    canRequest: writer && ready && availableLead && (status === 'none' || status === 'stale'),
    canDecide: writer && ready && status === 'pending' && leads.some((lead) => lead === user.id) &&
      isIndependentMeasureReviewer(user.id, requester, plan.ownerUserId, plan.deputy?.userId),
    needsReviewer: writer && ready && !availableLead && (status === 'none' || status === 'stale' || status === 'pending'),
  };
}

type ReviewCommand = { type: 'request'; basis: string } | { type: 'decide'; id: string; decision: string; note: string };

export async function saveMeasureReview(target: MeasureReviewTarget, command: ReviewCommand) {
  const where = readMeasureReviewTarget(target);
  if (!where || !command) return 'invalid' as const;
  const decision = command.type === 'decide' ? parseMeasureReviewDecision(command.decision, command.note) : null;
  if (command.type === 'request' ? !isSha256Hex(command.basis)
    : (!decision || !isRecordId(command.id))) return 'invalid' as const;
  const { user } = await requireSession();
  await assertProjectWriteAccess(where.projectId, user.id);
  return withProjectReleaseLock(where.projectId, async (tx) => {
    const actor = await findProjectAssignee(where.projectId, user.id, tx);
    if (!actor) return 'forbidden' as const;
    const context = await findReviewContext(tx, where, true);
    if (!context) return 'unavailable' as const;
    const { basis, ready, plan } = context;
    const latest = await tx.measureReview.findFirst({ where, select: { ...measureReviewSelect, reviewerId: true }, orderBy: measureReviewOrder });
    const leads = await reviewLeads(tx, where.projectId);
    const independent = (lead: string, requester: string) => isIndependentMeasureReviewer(lead, requester, plan.ownerUserId, plan.deputy?.userId);
    if (command.type === 'request') {
      if (command.basis !== basis) return 'changed' as const;
      if (!ready) return 'not-ready' as const;
      if (latest?.basis === basis) return 'saved' as const;
      if (!leads.some((lead) => independent(lead, user.id))) return 'no-reviewer' as const;
      await tx.measureReview.create({
        data: { ...where, basis, attempt: (latest?.attempt ?? 0) + 1, requesterId: user.id, requesterName: actor.name },
      });
      return 'saved' as const;
    }
    if (!latest || latest.id !== command.id || latest.basis !== basis) return 'changed' as const;
    if (!leads.includes(user.id) || !independent(user.id, latest.requesterId)) return 'forbidden' as const;
    if (!ready || !decision) return 'not-ready' as const;
    if (latest.decision) return latest.reviewerId === user.id && latest.decision === decision.decision && latest.note === decision.note
      ? 'saved' as const : 'changed' as const;
    await tx.measureReview.update({
      where: { id: latest.id }, data: { ...decision, reviewerId: user.id, reviewerName: actor.name, decidedAt: new Date() },
    });
    return 'saved' as const;
  });
}
