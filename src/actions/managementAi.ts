'use server';

import { createHash } from 'node:crypto';
import { assertProjectAccess, assertProjectWriteAccess, canWriteProject } from '@/lib/access';
import { getAiConfig, requestAiText } from '@/lib/aiProvider';
import { readAiReviewDecision, readSuggestionList } from '@/lib/aiSuggestions';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { managementFacts, readManagementPoint } from '@/lib/managementAi';
import { withProjectReleaseLock } from '@/lib/releaseLock';
import type { Prisma } from '@/generated/prisma/client';
import { getPortfolioProduct } from './portfolio';

type Content = { facts: ReturnType<typeof managementFacts>; points: NonNullable<ReturnType<typeof readManagementPoint>>[] };
const validId = (id: unknown) => typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('\0');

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
  if (!validId(projectId)) return null;
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [context, writable, summaries] = await Promise.all([
    readContext(projectId),
    canWriteProject(projectId, user.id),
    prisma.managementAiSummary.findMany({
      where: { projectId }, take: 10, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, basis: true, model: true, content: true, createdAt: true, decision: true,
        decisionNote: true, reviewedBy: true, reviewedAt: true },
    }),
  ]);
  if (!context) return null;
  return { writable, ready: context.facts.version !== null, summaries: summaries.map(({ basis, content, ...row }) => ({
    ...row, ...(content as unknown as Content), stale: context.basis !== basis,
  })) };
}

export async function generateManagementSummary(projectId: string, language: 'de' | 'en') {
  if (!validId(projectId) || (language !== 'de' && language !== 'en')) return 'invalid' as const;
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
  try { text = await requestAiText(config, prompt, 1800); }
  catch { return 'failed' as const; }
  const points = readSuggestionList(text, readManagementPoint, 6);
  if (!points?.length) return 'invalidResponse' as const;
  await assertProjectWriteAccess(projectId, user.id);
  if ((await readContext(projectId))?.basis !== context.basis) return 'stale' as const;
  const version = context.facts.version;
  return withProjectReleaseLock(projectId, async (tx) => {
    if (!await stillActive(tx, projectId, version)) return 'stale' as const;
    await tx.managementAiSummary.create({ data: {
      projectId, basis: context.basis, model: config.model, content: { points, facts: context.facts },
    } });
    return 'saved' as const;
  });
}

export async function decideManagementSummary(projectId: string, id: string, value: unknown, note: unknown) {
  const update = readAiReviewDecision(value, note);
  if (!validId(projectId) || !validId(id) || !update) return 'invalid' as const;
  const { user } = await requireSession();
  await assertProjectWriteAccess(projectId, user.id);
  const context = update.decision === 'accepted' ? await readContext(projectId) : null;
  return withProjectReleaseLock(projectId, async (tx) => {
    const row = await tx.managementAiSummary.findFirst({
      where: { id, projectId }, select: { basis: true, decision: true },
    });
    if (!row || row.decision) return 'stale' as const;
    if (update.decision === 'accepted') {
      const version = context?.facts.version;
      if (typeof version !== 'number' || context?.basis !== row.basis || !await stillActive(tx, projectId, version)) return 'stale' as const;
    }
    const reviewedAt = new Date();
    await tx.managementAiSummary.update({ where: { id }, data: { ...update, reviewedBy: user.name || user.id, reviewedAt } });
    await tx.auditLogEntry.create({ data: {
      action: 'management.ai-summary', actorId: user.id, targetType: 'project', targetId: projectId, createdAt: reviewedAt,
      details: { projectId, summaryId: id, decision: update.decision },
    } });
    return 'saved' as const;
  });
}
