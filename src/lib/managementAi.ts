import type { PortfolioRow } from '@/actions/portfolio';
import { readCitedReviewPoint } from './aiSuggestions';

export const managementSources = ['R', 'M', 'G', 'C', 'S'] as const;
const sourceSet = new Set<string>(managementSources);
const areas = ['status', 'priorities'] as const;

export function managementFacts({ versionNumber, lastRelease, summary, indicators }: PortfolioRow) {
  return {
    version: versionNumber,
    previouslyReleased: lastRelease !== null,
    R: { openCriticalRisks: indicators?.critical ?? null, untriagedHighFindings: summary.openHigh },
    M: { overdue: indicators?.overdue ?? null, verified: indicators?.verified ?? null, applicable: indicators?.applicable ?? null },
    G: { gate: summary.gate, hasSbom: indicators?.hasSbom ?? null },
    C: { roadmapComplete: summary.stationsDone, roadmapTotal: summary.stationsTotal,
      art14Open: summary.art14.open, art14Overdue: summary.art14.overdue, docsReady: indicators?.docsReady ?? null },
    S: { supportDays: summary.supportDays, acceptancesExpiringWithin30Days: indicators?.expiring ?? null },
  };
}

export function readManagementPoint(raw: unknown) {
  return readCitedReviewPoint(raw, areas, sourceSet);
}
