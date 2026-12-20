import type { Prisma } from '@/generated/prisma/client';
import type { assessModelGate } from '@/utils/modelCheck';
import { blockingVulns, GATE_SEVERITIES, type GateRun, type GateSeverity } from './ciGate';
import { policyWaiverKey } from './policy';
import type { loadGateFindings } from './policyRun';

export function captureGateDetails(
  { vulns, policies, components, policyViolations, waivers }: Awaited<ReturnType<typeof loadGateFindings>>,
  selectedRuns: readonly (GateRun & { id: string })[],
  modelResults: ReturnType<typeof assessModelGate>['results'],
  failOn: GateSeverity,
) {
  const blocking = new Set(blockingVulns(vulns, failOn));
  const byWaiverKey = new Map(waivers.map((waiver) => [policyWaiverKey(waiver), waiver]));
  return {
    schemaVersion: 1,
    findings: vulns.map((finding) => ({
      id: finding.id, advisoryId: finding.osvId, componentKey: finding.componentKey,
      componentName: finding.componentName, componentVersion: finding.componentVersion,
      severity: finding.severity, epss: finding.epss, cwes: finding.cwes,
      kevAddedAt: finding.kevAddedAt?.toISOString() ?? null, blocks: blocking.has(finding),
      status: finding.status, suppressed: finding.suppressed, justification: finding.justification,
      remediation: { category: finding.remediationCategory, details: finding.remediationDetails, url: finding.remediationUrl },
    })),
    policies: policies.map(({ id, name, violation, operator, conditions }) => ({
      id, name, violation, operator,
      conditions: conditions.map(({ subject, value }) => ({ subject, ...(value !== undefined && { value }) })),
    })),
    components: components.map(({ key, name, version, purl, licenses }) => ({ key, name, version, purl, licenses })),
    violations: policyViolations.map((violation) => {
      const { policyId, componentKey, level, reasons, waived } = violation;
      const exemption = byWaiverKey.get(policyWaiverKey(violation));
      return {
        policyId, componentKey, level, reasons, blocks: level === 'fail' && !waived,
        waiver: exemption ? { reason: exemption.reason, byName: exemption.byName, createdAt: exemption.createdAt.toISOString() } : null,
      };
    }),
    runCounts: selectedRuns.flatMap(({ id, metrics }) => {
      if (!metrics || typeof metrics !== 'object' || !('critical' in metrics) || typeof metrics.critical !== 'number') return [];
      const counts = Object.fromEntries([...GATE_SEVERITIES, 'findings'].flatMap((key) => {
        const value = (metrics as Record<string, unknown>)[key];
        return typeof value === 'number' ? [[key, value] as const] : [];
      }));
      return [{ id, counts }];
    }),
    model: modelResults.map(({ diagramId, open, covered, dismissed }) => ({
      diagramId,
      open: open.map(({ id, ruleId, severity }) => ({ id, ruleId, severity })),
      covered: covered.map(({ id, ruleId, severity, coveredBy }) => ({
        id, ruleId, severity, assumption: coveredBy ? { ...coveredBy } : null,
      })),
      dismissed: dismissed.map(({ finding: { id, ruleId, severity }, reason }) => ({ id, ruleId, severity, reason })),
    })),
  } satisfies Prisma.InputJsonObject;
}
