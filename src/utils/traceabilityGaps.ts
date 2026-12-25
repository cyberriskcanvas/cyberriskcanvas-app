import type { DiagramSummary } from './aggregateDiagram';
import type { VerificationStatus } from './measureVerification';
import { requirementCode, type ProductSecurityRequirement } from './productSecurityRequirements';
import { riskAcceptanceState, riskPlanningDate } from './riskPlanning';

export const traceabilityGapKinds = [
  'threat-without-risk', 'high-risk-without-measure', 'risk-without-test',
  'requirement-without-measure', 'measure-without-evidence', 'implemented-without-verification',
] as const;
export type TraceabilityGapKind = (typeof traceabilityGapKinds)[number];

export type TraceabilityGap = {
  kind: TraceabilityGapKind;
  id: string;
  label: string;
  component?: { id: string; label: string };
  requirements?: ProductSecurityRequirement[];
  verification?: VerificationStatus;
};

const key = (component: string, id: string | undefined) => JSON.stringify([component, id]);

export function collectTraceabilityGaps(
  summary: DiagramSummary, requirements: ProductSecurityRequirement[], today = riskPlanningDate(),
): TraceabilityGap[] {
  const gaps: TraceabilityGap[] = [];
  const ratedThreats = new Set(summary.risks.map((risk) => key(risk.componentId, risk.threatId)));
  const riskMeasures = new Set<string>();
  const testedRisks = new Set<string>();
  const documentedAcceptances = new Set<string>();
  const linkedRequirements = new Set<string>();
  const rows = new Map(summary.traceabilityRows.map((row) => [key(row.componentId, row.measureId), row]));

  for (const threat of summary.threats) {
    if (!ratedThreats.has(key(threat.componentId, threat.id))) {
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

    riskMeasures.add(riskKey);
    for (const id of measure.securityRequirementIds ?? []) linkedRequirements.add(id);
    const row = rows.get(key(measure.componentId, measure.id));
    if (row?.verification.tests.some((test) => test.status !== 'missing')) testedRisks.add(riskKey);

    const subject = {
      id: measure.id, label: measure.title, component: { id: measure.componentId, label: measure.componentLabel },
      requirements: row?.requirements.flatMap(({ requirement }) => requirement && !requirement.archived ? [requirement] : []),
    };
    if (!measure.evidenceLink?.trim() && !measure.evidenceFiles?.length) {
      gaps.push({ ...subject, kind: 'measure-without-evidence' });
    }
    if (measure.status === 'mitigated' && row && row.verification.status !== 'verified') {
      gaps.push({ ...subject, kind: 'implemented-without-verification', verification: row.verification.status });
    }
  }

  for (const risk of summary.risks) {
    const riskKey = key(risk.componentId, risk.id);
    const hasMeasures = riskMeasures.has(riskKey);
    // An acceptance recorded as a measure documents a decision without technical treatment.
    const acceptance = riskAcceptanceState(risk, today);
    if (acceptance === 'accepted' || (acceptance === 'none' && !hasMeasures && documentedAcceptances.has(riskKey))) continue;
    const subject = { id: risk.id, label: risk.threatName || risk.id, component: { id: risk.componentId, label: risk.componentLabel } };
    if (!hasMeasures && (risk.level === 'critical' || risk.level === 'high')) {
      gaps.push({ ...subject, kind: 'high-risk-without-measure' });
    }
    if (!testedRisks.has(riskKey)) gaps.push({ ...subject, kind: 'risk-without-test' });
  }

  for (const requirement of requirements) {
    if (requirement.archived || linkedRequirements.has(requirement.id)) continue;
    gaps.push({
      kind: 'requirement-without-measure', id: requirement.id,
      label: `${requirementCode(requirement.number)} · ${requirement.title}`,
    });
  }

  return gaps;
}
