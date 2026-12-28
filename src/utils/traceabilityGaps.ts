import type { CiLatest } from '@/lib/ciTestStatus';
import type { DiagramNode } from '@/types';
import { aggregateDiagram, type DiagramSummary } from './aggregateDiagram';
import type { VerificationStatus } from './measureVerification';
import { requirementCode, type ProductSecurityRequirement } from './productSecurityRequirements';
import { riskAcceptanceState, riskPlanningDate } from './riskPlanning';

export const traceabilityGapKinds = [
  'threat-without-risk', 'high-risk-without-measure', 'risk-without-test',
  'requirement-without-measure', 'measure-without-evidence', 'implemented-without-verification',
] as const;
export type TraceabilityGapKind = (typeof traceabilityGapKinds)[number];

export const traceabilityMetrics = [
  'ratedThreats', 'highRisksWithMeasures', 'requirementsWithMeasures', 'measuresWithTests',
  'measuresWithEvidence', 'verifiedImplementedMeasures', 'residualRisksWithVerifiedMeasures', 'completeRiskChains',
] as const;
export type TraceabilityMetric = (typeof traceabilityMetrics)[number];
export type TraceabilityCoverage = Record<TraceabilityMetric, { covered: number; total: number }>;

export type TraceabilityGap = {
  kind: TraceabilityGapKind;
  id: string;
  label: string;
  diagram?: { id: string; label: string };
  component?: { id: string; label: string };
  requirements?: ProductSecurityRequirement[];
  verification?: VerificationStatus;
};

const key = (component: string, id: string | undefined) => JSON.stringify([component, id]);

export type TraceabilityReport = { gaps: TraceabilityGap[]; coverage: TraceabilityCoverage };

function createCoverage(): TraceabilityCoverage {
  return Object.fromEntries(traceabilityMetrics.map((metric) => [metric, { covered: 0, total: 0 }])) as TraceabilityCoverage;
}

function record(coverage: TraceabilityCoverage, metric: TraceabilityMetric, covered: boolean) {
  coverage[metric].total++;
  if (covered) coverage[metric].covered++;
}

export function collectTraceabilityReport(
  summary: DiagramSummary, requirements: ProductSecurityRequirement[], today = riskPlanningDate(),
): TraceabilityReport {
  const active = requirements.filter(({ archived }) => !archived);
  const linkedRequirements = new Set<string>();
  const coverage = createCoverage();
  const gaps = collectDiagramGaps(summary, new Set(active.map(({ id }) => id)), linkedRequirements, coverage, today);
  return { gaps: [...gaps, ...requirementGaps(active, linkedRequirements, coverage)], coverage };
}

export function collectProductTraceabilityReport(
  diagrams: readonly { id: string; name: string; nodes: DiagramNode[] }[],
  requirements: ProductSecurityRequirement[], ciLatest: CiLatest[], today = riskPlanningDate(),
): TraceabilityReport {
  const active = requirements.filter(({ archived }) => !archived);
  const activeIds = new Set(active.map(({ id }) => id));
  const linkedRequirements = new Set<string>();
  const coverage = createCoverage();
  const gaps = diagrams.flatMap(({ id, name, nodes }) =>
    collectDiagramGaps(aggregateDiagram(nodes, ciLatest, requirements), activeIds, linkedRequirements, coverage, today)
      .map((gap) => ({ ...gap, diagram: { id, label: name } })));
  return { gaps: [...gaps, ...requirementGaps(active, linkedRequirements, coverage)], coverage };
}

function collectDiagramGaps(
  summary: DiagramSummary, activeRequirements: Set<string>, linkedRequirements: Set<string>,
  coverage: TraceabilityCoverage, today: string,
): TraceabilityGap[] {
  const gaps: TraceabilityGap[] = [];
  const ratedThreats = new Set(summary.risks.map((risk) => key(risk.componentId, risk.threatId)));
  const confirmedThreats = new Set<string>();
  const treatmentByRisk = new Map<string, { hasTest: boolean; allVerified: boolean; allDocumented: boolean }>();
  const documentedAcceptances = new Set<string>();
  const rows = new Map(summary.traceabilityRows.map((row) => [key(row.componentId, row.measureId), row]));

  for (const threat of summary.threats) {
    const threatKey = key(threat.componentId, threat.id);
    confirmedThreats.add(threatKey);
    const rated = ratedThreats.has(threatKey);
    record(coverage, 'ratedThreats', rated);
    if (!rated) {
      gaps.push({
        kind: 'threat-without-risk', id: threat.id, label: threat.name,
        component: { id: threat.componentId, label: threat.componentLabel },
      });
    }
  }

  for (const measure of summary.measures) {
    const riskKey = key(measure.componentId, measure.riskId);
    if (measure.riskAccepted || measure.status === 'risk-accepted') {
      if (measure.acceptedBy?.trim() && measure.acceptanceReason?.trim()) documentedAcceptances.add(riskKey);
      continue;
    }

    const row = rows.get(key(measure.componentId, measure.id));
    const requirements = (measure.securityRequirementIds ?? []).filter((id) => activeRequirements.has(id));
    for (const id of requirements) linkedRequirements.add(id);
    const hasTest = row?.verification.tests.some((test) => test.status !== 'missing') ?? false;
    const hasEvidence = Boolean(measure.evidenceLink?.trim() || measure.evidenceFiles?.length);
    const verification = row?.verification.status ?? 'unlinked';
    const verified = verification === 'verified';
    record(coverage, 'measuresWithTests', hasTest);
    record(coverage, 'measuresWithEvidence', hasEvidence);
    if (measure.riskId) {
      const previous = treatmentByRisk.get(riskKey);
      treatmentByRisk.set(riskKey, {
        hasTest: hasTest || (previous?.hasTest ?? false),
        allVerified: verified && (previous?.allVerified ?? true),
        allDocumented: hasEvidence && requirements.length > 0 && (previous?.allDocumented ?? true),
      });
    }

    const subject = {
      id: measure.id, label: measure.title, component: { id: measure.componentId, label: measure.componentLabel },
      requirements: row?.requirements.flatMap(({ requirement }) => requirement && !requirement.archived ? [requirement] : []),
    };
    if (!hasEvidence) {
      gaps.push({ ...subject, kind: 'measure-without-evidence' });
    }
    if (measure.status === 'mitigated') {
      record(coverage, 'verifiedImplementedMeasures', verified);
      if (!verified) gaps.push({ ...subject, kind: 'implemented-without-verification', verification });
    }
  }

  for (const risk of summary.risks) {
    const riskKey = key(risk.componentId, risk.id);
    const treatment = treatmentByRisk.get(riskKey);
    // An acceptance recorded as a measure documents a decision without technical treatment.
    const acceptance = riskAcceptanceState(risk, today);
    if (acceptance === 'accepted' || (acceptance === 'none' && !treatment && documentedAcceptances.has(riskKey))) continue;
    const subject = { id: risk.id, label: risk.threatName || risk.id, component: { id: risk.componentId, label: risk.componentLabel } };
    if (risk.level === 'critical' || risk.level === 'high') {
      record(coverage, 'highRisksWithMeasures', Boolean(treatment));
      if (!treatment) gaps.push({ ...subject, kind: 'high-risk-without-measure' });
    }
    if (!treatment?.hasTest) gaps.push({ ...subject, kind: 'risk-without-test' });
    if (risk.residualRisk) record(coverage, 'residualRisksWithVerifiedMeasures', treatment?.allVerified ?? false);
    record(coverage, 'completeRiskChains', Boolean(
      risk.residualRisk && treatment?.allVerified && treatment.allDocumented &&
      confirmedThreats.has(key(risk.componentId, risk.threatId)) &&
      risk.treatment.assets.some(({ label }) => label !== undefined),
    ));
  }

  return gaps;
}

function requirementGaps(
  active: ProductSecurityRequirement[], linked: Set<string>, coverage: TraceabilityCoverage,
): TraceabilityGap[] {
  const gaps: TraceabilityGap[] = [];
  for (const { id, number, title } of active) {
    const covered = linked.has(id);
    record(coverage, 'requirementsWithMeasures', covered);
    if (!covered) gaps.push({ kind: 'requirement-without-measure', id, label: `${requirementCode(number)} · ${title}` });
  }
  return gaps;
}
