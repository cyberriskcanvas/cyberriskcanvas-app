import { describe, expect, it } from 'vitest';
import { assessFindingPriority, compareFindingPriority, elevatedEpss } from '../findingPriority';
import type { SbomArchitectureComponent } from '../sbomArchitecture';

const finding = { severity: 'MEDIUM', cvssScore: 5.2, status: 'open' };
const site = (exposure: SbomArchitectureComponent['exposure'], rating: number | null): SbomArchitectureComponent => ({
  exposure, diagramId: 'diagram', diagramName: 'Product', componentId: 'node', name: 'Controller', zone: null,
  assets: [{ id: 'a', name: 'Process data', protectionNeed: rating }], keys: [], verifiedMeasures: 0, dataFlows: [],
});

describe('remediation priority', () => {
  it('orders findings on the worklist without acting on closed or suppressed findings', () => {
    const urgent = assessFindingPriority({ ...finding, severity: 'LOW', exploited: true, status: 'affected' }, []);
    const high = assessFindingPriority({ ...finding, severity: 'CRITICAL', cvssScore: 9.2 }, []);
    const closed = assessFindingPriority({ ...finding, exploited: true, status: 'not_affected' }, []);
    const suppressed = assessFindingPriority({ ...finding, exploited: true, suppressed: true }, []);
    const review = assessFindingPriority({ ...finding, severity: null, cvssScore: null }, undefined);
    expect([high, closed, urgent, suppressed, review].sort(compareFindingPriority).map(({ rule }) => rule))
      .toEqual(['kev', 'highSeverity', 'missingSeverity', 'closed', 'suppressed']);
  });

  it('uses the protection need of the internet-facing deployment and keeps incomplete context neutral', () => {
    const internet = site('internet', null);
    const internal = site('local-network', 5);
    expect(assessFindingPriority(finding, undefined).rule).toBe('routine');
    expect(assessFindingPriority(finding, [internet, internal]).rule).toBe('routine');
    expect(assessFindingPriority(finding, [site('internet', 4), internal]).rule).toBe('publicHighProtection');
    expect(assessFindingPriority(finding, [{ ...site('internet', 5), verifiedMeasures: 2 }]).level).toBe('high');
  });

  it('explains the EPSS escalation and handles missing ratings', () => {
    expect(assessFindingPriority({ ...finding, epss: elevatedEpss }, []).rule).toBe('elevatedEpss');
    expect(assessFindingPriority({ ...finding, epss: elevatedEpss - 0.001 }, []).rule).toBe('routine');
    expect(assessFindingPriority({ ...finding, epss: 2 }, []).rule).toBe('routine');
    expect(assessFindingPriority({ ...finding, severity: null, cvssScore: 9.5 }, []).rule).toBe('highSeverity');
    expect(assessFindingPriority({ ...finding, severity: 'NONE', cvssScore: 0 }, []).rule).toBe('routine');
  });
});
