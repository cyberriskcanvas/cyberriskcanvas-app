import { prisma } from './db';
import { CI_SOURCES } from './ciEval';
import { loadGateFindings } from './policyRun';
import { assessGate, blockingVulns, evaluateGate, GATE_SEVERITIES, latestRunsPerSourcePart, runFails, type GateSeverity } from './ciGate';
import { assessModelGate } from '@/utils/modelCheck';
import { captureGateDetails } from './ciReleaseEvidence';
import { sanitizeDismissed } from './modelCheckDismissed';
import { readReleaseCompliance, type ReleaseComplianceSnapshot } from './releaseCompliance';
import { readProductCompliance } from './releaseComplianceStore';
import { readReleaseDiagrams, type ReleaseDiagrams } from './releaseDiagrams';
import type { DiagramEdge, DiagramNode } from '@/types';
import type { Prisma } from '@/generated/prisma/client';

/** failOn null = the project's setting. */
export interface GateParams { require: string[]; failOn: GateSeverity | null; checkModel: boolean }

/** ?require=sast,sbom,model&failOn=high: shared by the gate and the release endpoint. Without failOn the project's setting applies. */
export function parseGateParams(q: URLSearchParams): GateParams | { error: string } {
  const requested = (q.get('require') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  // "model" is not a CI source: it asks for the architecture check of the project model
  const require = requested.filter((s) => s !== 'model');
  const badSource = require.find((s) => !(CI_SOURCES as readonly string[]).includes(s));
  if (badSource) return { error: `Unknown source '${badSource}' in require` };
  const failOn = q.get('failOn')?.toLowerCase() || null;
  if (failOn !== null && !isGateSeverity(failOn)) {
    return { error: `failOn must be one of ${GATE_SEVERITIES.join(', ')}` };
  }
  return { require, failOn, checkModel: requested.includes('model') };
}

export const isGateSeverity = (v: unknown): v is GateSeverity => (GATE_SEVERITIES as readonly unknown[]).includes(v);

/** The project's gate threshold (default high). */
export async function projectFailOn(projectId: string, database: Pick<Prisma.TransactionClient, 'project'> = prisma): Promise<GateSeverity> {
  const p = await database.project.findUnique({ where: { id: projectId }, select: { gateFailOn: true } });
  return isGateSeverity(p?.gateFailOn) ? p.gateFailOn : 'high';
}

export async function computeGate(
  projectId: string,
  version: { id: string; status: string },
  p: GateParams,
) {
  const { assessment } = await assessVersionGate(projectId, version, p);
  return assessment.result;
}

async function assessVersionGate(
  projectId: string,
  version: { id: string; status: string },
  p: GateParams,
  releaseDiagrams?: ReleaseDiagrams,
  releaseCompliance?: ReleaseComplianceSnapshot,
  database: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const versionId = version.id;
  const failOn = p.failOn ?? (await projectFailOn(projectId, database));
  const [findings, runs] = await Promise.all([
    loadGateFindings(versionId, projectId, database),
    database.ciRun.findMany({
      where: { versionId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, source: true, part: true, result: true, summary: true, createdAt: true, metrics: true },
    }),
  ]);

  let model: { diagramCount: number; openHighFindings: number; dismissedFindingIds: string[] } | null = null;
  let modelResults: ReturnType<typeof assessModelGate>['results'] = [];
  if (p.checkModel) {
    const [project, diagrams, frozen] = await Promise.all([
      database.project.findUnique({ where: { id: projectId }, select: { modelCheckDismissed: true } }),
      version.status === 'frozen'
        ? database.diagramVersion.findMany({ where: { projectVersionId: versionId }, select: { diagramId: true, nodes: true, edges: true } })
        : releaseDiagrams ?? readReleaseDiagrams(projectId, database),
      version.status === 'frozen'
        ? database.projectVersion.findUnique({ where: { id: versionId, projectId }, select: { complianceSnapshot: true } })
        : null,
    ]);
    const compliance = releaseCompliance ?? readReleaseCompliance(frozen?.complianceSnapshot) ?? await readProductCompliance(projectId, database);
    const dismissed = sanitizeDismissed(project?.modelCheckDismissed);
    const modelGate = assessModelGate(diagrams.map((diagram) => ({
      id: 'diagramId' in diagram ? diagram.diagramId : diagram.id,
      nodes: (diagram.nodes ?? []) as unknown as DiagramNode[],
      edges: (diagram.edges ?? []) as unknown as DiagramEdge[],
    })), {
      decidedRequirements: new Set(Object.keys(compliance.checklist)),
      operatingProfile: compliance.operatingProfile,
    }, dismissed);
    model = { diagramCount: diagrams.length, openHighFindings: modelGate.openHighFindings, dismissedFindingIds: Object.keys(dismissed).sort() };
    modelResults = modelGate.results;
  }

  const assessment = assessGate({ ...findings, runs, require: p.require, failOn, modelHighFindings: model?.openHighFindings });
  return { assessment, model, modelResults, findings };
}

export async function evaluateCiRelease(
  projectId: string,
  version: { id: string; status: string },
  params: GateParams,
  diagrams?: ReleaseDiagrams,
  compliance?: ReleaseComplianceSnapshot,
  database: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const { assessment, model, modelResults, findings } = await assessVersionGate(projectId, version, params, diagrams, compliance, database);
  const { result, runs, vulnerabilities, policyViolations } = assessment;
  const decision = result.pass ? {
    schemaVersion: 1,
    checkedAt: new Date().toISOString(),
    pass: true,
    failOn: result.failOn,
    failOnSource: params.failOn === null ? 'product' : 'pipeline',
    requiredSources: [...new Set(params.require)],
    model,
    runs: runs.map(({ run, blocks }) => ({
      id: run.id, source: run.source, part: run.part, uploadedAt: run.createdAt.toISOString(),
      result: run.result, blocks,
    })),
    vulnerabilities,
    policyViolations,
  } satisfies Prisma.InputJsonObject : null;
  const ciTestRuns = runs.map(({ run, blocks }) => ({
    source: run.source, result: blocks ? 'findings' : 'ok',
  }));
  return decision
    ? { result, decision, details: captureGateDetails(findings, runs.map(({ run }) => run), modelResults, result.failOn), ciTestRuns }
    : { result, decision: null, details: undefined, ciTestRuns };
}

/** Gate state of one version for the product overview: latest run per source, reasons, verdict, blocking findings. */
export async function productGate(versionId: string, gateFailOn: string) {
  const [runs, { vulns, policyViolations }] = await Promise.all([
    prisma.ciRun.findMany({ where: { versionId }, select: { source: true, part: true, result: true, summary: true, createdAt: true, metrics: true } }),
    loadGateFindings(versionId),
  ]);
  const failOn = isGateSeverity(gateFailOn) ? gateFailOn : 'high';
  const gate = evaluateGate({ vulns, policyViolations, runs, failOn });
  return {
    ciLatest: latestRunsPerSourcePart(runs).map((r) => ({ source: r.source, result: runFails(r, failOn) ? 'findings' : 'ok' })),
    gateReasons: gate.reasons as Array<{ code: string }>,
    gatePass: runs.length === 0 && vulns.length === 0 && policyViolations.length === 0 ? null : gate.pass,
    openHigh: blockingVulns(vulns, failOn).length,
  };
}
