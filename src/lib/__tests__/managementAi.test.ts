import { describe, expect, it } from 'vitest';
import type { PortfolioRow } from '@/actions/portfolio';
import { managementFacts, readManagementPoint } from '../managementAi';

describe('management summaries', () => {
  it('distinguishes known zeros from missing values and excludes product metadata', () => {
    const row: PortfolioRow = {
      projectId: 'private-id', diagramId: 'private-diagram', name: 'Private product', productFamily: 'Private family',
      teamName: 'Private team', craClass: 'private-class', versionNumber: 7, lastRelease: 'private-release',
      summary: { currentStation: null, stationsDone: 0, stationsTotal: 7, gate: 'unknown', openHigh: null,
        art14: { open: 0, overdue: 0 }, supportDays: null, assessment: 'none' },
      indicators: { critical: 0, overdue: 0, verified: 0, applicable: 0, expiring: 0, hasSbom: false, docsReady: false },
    };
    const facts = managementFacts(row);
    expect(facts.R).toEqual({ openCriticalRisks: 0, untriagedHighFindings: null });
    expect(facts.G).toEqual({ gate: 'unknown', hasSbom: false });
    expect(facts.S.supportDays).toBeNull();
    expect(facts.previouslyReleased).toBe(true);
    expect(JSON.stringify(facts).toLowerCase()).not.toContain('private');
    expect(managementFacts({ ...row, indicators: null }).R.openCriticalRisks).toBeNull();
  });

  it('requires documented metric references for every observation', () => {
    const point = { area: 'priorities', observation: 'Check the backlog.', nextStep: 'Review overdue measures.' };
    expect(readManagementPoint({ ...point, sources: ['M', 'R', 'M'] })).toEqual({ ...point, sources: ['M', 'R'] });
    expect(readManagementPoint({ ...point, sources: ['M', 'P99'] })).toBeNull();
    expect(readManagementPoint({ ...point, sources: [] })).toBeNull();
    expect(readManagementPoint({ ...point, area: 'approval', sources: ['G'] })).toBeNull();
  });
});
