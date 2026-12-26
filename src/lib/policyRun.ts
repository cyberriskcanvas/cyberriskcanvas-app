import type { Prisma } from '@/generated/prisma/client';
import { prisma } from './db';
import { loadFindings } from './findings';
import { evaluatePolicies, policyWaiverKey, VIOLATION_LEVELS, type Policy, type PolicyCondition, type Violation } from './policy';

export function toPolicy(row: { id: string; name: string; violation: string; operator: string; conditions: unknown; projectIds: string[] }): Policy {
  return {
    id: row.id, name: row.name, projectIds: row.projectIds,
    violation: (VIOLATION_LEVELS as readonly string[]).includes(row.violation) ? (row.violation as Policy['violation']) : 'fail',
    operator: row.operator === 'all' ? 'all' : 'any',
    conditions: Array.isArray(row.conditions) ? (row.conditions as PolicyCondition[]) : [],
  };
}

type PolicyDb = Pick<Prisma.TransactionClient, 'policy' | 'projectSbomComponent' | 'policyWaiver' | '$queryRaw'>;

/** Violations of the given versions. Without any policy nothing is loaded. */
export async function loadViolations(versionIds: string[], database: PolicyDb = prisma): Promise<Violation[]> {
  return (await loadPolicyEvaluation(versionIds, () => loadFindings({ versionIds }, database), undefined, database)).policyViolations;
}

async function loadPolicyEvaluation(
  versionIds: string[],
  readFindings: () => ReturnType<typeof loadFindings>,
  projectId?: string,
  database: PolicyDb = prisma,
) {
  const policies = versionIds.length === 0 ? [] : (await database.policy.findMany({
    where: projectId ? { OR: [{ projectIds: { isEmpty: true } }, { projectIds: { has: projectId } }] } : undefined,
    orderBy: { id: 'asc' },
  })).map(toPolicy);
  if (policies.length === 0) return { policies, components: [], waivers: [], policyViolations: [] };
  const [components, findings, waivers] = await Promise.all([
    database.projectSbomComponent.findMany({
      where: { versionId: { in: versionIds }, projectId },
      distinct: ['versionId', 'key'],
      select: { projectId: true, versionId: true, key: true, name: true, version: true, purl: true, licenses: true },
    }),
    readFindings(),
    database.policyWaiver.findMany({
      where: projectId ? { projectId } : undefined,
      select: { policyId: true, projectId: true, componentKey: true, reason: true, byName: true, createdAt: true },
    }),
  ]);
  const policyViolations = evaluatePolicies(policies, components, findings, new Set(waivers.map(policyWaiverKey)));
  return { policies, components, waivers, policyViolations };
}

/** Findings and policy violations of one version: what the release gate judges besides the CI runs. */
export async function loadGateFindings(versionId: string, projectId?: string, database: PolicyDb = prisma) {
  const findings = loadFindings({ versionIds: [versionId], projectIds: projectId ? [projectId] : undefined }, database);
  const [vulns, evaluation] = await Promise.all([findings, loadPolicyEvaluation([versionId], () => findings, projectId, database)]);
  return { vulns, ...evaluation };
}
