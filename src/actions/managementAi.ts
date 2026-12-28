'use server';

import { createHash } from 'node:crypto';
import { assertProjectAccess, assertProjectWriteAccess, canWriteProject } from '@/lib/access';
import { getAiConfig, requestAiText } from '@/lib/aiProvider';
import { decideAiReview, listAiReviews, saveAiReview } from '@/lib/aiReviewEngine';
import { readAiReviewDecision, readSuggestionList } from '@/lib/aiSuggestions';
import { requireSession } from '@/lib/auth';
import { managementFacts, readManagementPoint } from '@/lib/managementAi';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { Prisma } from '@/generated/prisma/client';
import { isRecordId } from '@/utils/validation';
import { getPortfolioProduct } from './portfolio';

type Content = { facts: ReturnType<typeof managementFacts>; points: NonNullable<ReturnType<typeof readManagementPoint>>[] };
const reviewScope = (projectId: string) => ({ projectId, kind: 'management' as const, targetKey: projectId });

async function readContext(projectId: string) {
  const row = await getPortfolioProduct(projectId);
  if (!row) return null;
  const facts = managementFacts(row);
  return { facts, basis: createHash('sha256').update(JSON.stringify(facts)).digest('hex') };
}

async function stillActive(tx: Prisma.TransactionClient, projectId: string, version: number) {
  const active = await tx.projectVersion.findFirst({
    where: { projectId, status: 'active' }, orderBy: { number: 'desc' }, select: { number: true },
  });
  return active?.number === version;
}

export async function listManagementSummaries(projectId: string) {
  if (!isRecordId(projectId)) return null;
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [context, writable] = await Promise.all([readContext(projectId), canWriteProject(projectId, user.id)]);
  if (!context) return null;
  const summaries = await listAiReviews<Content>(reviewScope(projectId), { checkStale: true, currentBasis: context.basis });
  return { writable, ready: context.facts.version !== null, summaries };
}

export async function generateManagementSummary(projectId: string, language: 'de' | 'en') {
  if (!isRecordId(projectId) || (language !== 'de' && language !== 'en')) return 'invalid' as const;
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  const config = getAiConfig();
  if (!config) return 'unavailable' as const;
  const context = await readContext(projectId);
  if (!context || context.facts.version === null) return 'stale' as const;
  const prompt = `Write a concise management summary of the documented state of this one product.
Use only these metrics. null and unknown mean unavailable and must never be treated as zero or successful.
Separate observed status from proposed follow-up. Highlight overdue actions and missing information where applicable.
Do not declare compliance, risk acceptance or release approval. Cite each statement using only these reference groups:
R risks and findings, M measures, G release gate and SBOM, C documentation and reporting, S support and expiring acceptances.
Write one to six short statements in ${language === 'de' ? 'German' : 'English'}.
${JSON.stringify(context.facts)}
Return only a JSON array with objects shaped like {"area":"status","observation":"...","nextStep":"...","sources":["R"]}.
Area must be status or priorities.`;
  let text: string;
  try { text = await requestAiText(config, prompt, 1800, { userId: user.id }); }
  catch { return 'failed' as const; }
  const points = readSuggestionList(text, readManagementPoint, 6);
  if (!points?.length) return 'invalidResponse' as const;
  const version = context.facts.version;
  return withProjectReleaseLock(projectId, async (tx) => {
    if (!await canWriteProject(projectId, user.id, tx) || !await stillActive(tx, projectId, version)) return 'stale' as const;
    if ((await readContext(projectId))?.basis !== context.basis) return 'stale' as const;
    await saveAiReview(tx, reviewScope(projectId), {
      basis: context.basis, model: config.model, content: { points, facts: context.facts },
    });
    return 'saved' as const;
  });
}

export async function decideManagementSummary(projectId: string, id: string, value: unknown, note: unknown) {
  const update = readAiReviewDecision(value, note);
  if (!isRecordId(projectId) || !isRecordId(id) || !update) return 'invalid' as const;
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  return withProjectReleaseLock(projectId, async (tx) => {
    if (!await canWriteProject(projectId, user.id, tx)) return 'stale' as const;
    const context = update.decision === 'accepted' ? await readContext(projectId) : null;
    if (update.decision === 'accepted') {
      const version = context?.facts.version;
      if (typeof version !== 'number' || !await stillActive(tx, projectId, version)) return 'stale' as const;
    }
    return decideAiReview(tx, reviewScope(projectId), {
      id, user, update, currentBasis: context?.basis ?? null, requireFreshContext: update.decision === 'accepted',
      audit: {
        action: 'management.ai-summary', targetType: 'project', targetId: projectId,
        details: { projectId, summaryId: id, decision: update.decision },
      },
    });
  });
}
