import { scoreToSeverityV3, severityRank } from '@/lib/cvss';
import type { SbomArchitectureComponent } from './sbomArchitecture';

export const elevatedEpss = 0.1;

type FindingInput = {
  status: string;
  suppressed?: boolean;
  exploited?: boolean;
  severity: string | null;
  cvssScore: number | null;
  epss?: number | null;
};

const priorities = { urgent: 4, high: 3, review: 2, normal: 1, closed: 0 } as const;
type Priority = keyof typeof priorities;
type Rule = 'kev' | 'highSeverity' | 'publicHighProtection' | 'elevatedEpss' | 'missingSeverity' | 'routine' | 'closed' | 'suppressed';

export function assessFindingPriority(finding: FindingInput, locations: readonly SbomArchitectureComponent[] | undefined) {
  const score = finding.cvssScore;
  const cvss = typeof score === 'number' && score >= 0 && score <= 10 ? score : null;
  const reportedRank = severityRank(finding.severity);
  const reportedSeverityKnown = reportedRank > 0 || finding.severity?.toUpperCase() === 'NONE';
  const severity = reportedSeverityKnown || cvss === null ? reportedRank : severityRank(scoreToSeverityV3(cvss));
  const probability = finding.epss;
  const epss = typeof probability === 'number' && probability >= 0 && probability <= 1 ? probability : null;
  const publicDeployment = locations?.some(({ exposure }) => exposure === 'internet') ?? false;
  const highProtection = (location: SbomArchitectureComponent) => location.assets.some(({ protectionNeed }) => (protectionNeed ?? 0) >= 4);
  const publicHighProtection = locations?.some((location) => location.exposure === 'internet' && highProtection(location)) ?? false;

  let level: Priority = 'normal';
  let rule: Rule = 'routine';
  if (finding.suppressed || finding.status === 'fixed' || finding.status === 'not_affected') {
    level = 'closed';
    rule = finding.suppressed ? 'suppressed' : 'closed';
  } else if (finding.exploited) {
    level = 'urgent';
    rule = 'kev';
  } else if (severity >= 3) {
    level = 'high';
    rule = 'highSeverity';
  } else if (publicHighProtection) {
    level = 'high';
    rule = 'publicHighProtection';
  } else if (epss !== null && epss >= elevatedEpss && (severity >= 2 || publicDeployment)) {
    level = 'high';
    rule = 'elevatedEpss';
  } else if (!reportedSeverityKnown && cvss === null) {
    level = 'review';
    rule = 'missingSeverity';
  }

  return { level, rule, severity, cvss, epss, publicDeployment, highProtection: locations?.some(highProtection) ?? false };
}

type Assessment = ReturnType<typeof assessFindingPriority>;

export function compareFindingPriority(a: Assessment, b: Assessment) {
  return priorities[b.level] - priorities[a.level] || b.severity - a.severity ||
    Number(b.publicDeployment) - Number(a.publicDeployment) || Number(b.highProtection) - Number(a.highProtection) ||
    (b.cvss ?? -1) - (a.cvss ?? -1) || (b.epss ?? -1) - (a.epss ?? -1);
}
