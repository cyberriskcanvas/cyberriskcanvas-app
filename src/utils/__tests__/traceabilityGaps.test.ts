import { describe, expect, it } from 'vitest';
import type { DiagramNode, Measure, Risk, SecurityTest } from '@/types';
import { aggregateDiagram } from '../aggregateDiagram';
import type { ProductSecurityRequirement } from '../productSecurityRequirements';
import { collectProductTraceabilityReport, collectTraceabilityReport } from '../traceabilityGaps';

const today = '2026-07-26';
const threat = { id: 'threat', name: 'Tampering', stride: 'T' } as const;
const risk: Risk = { id: 'risk', threatId: threat.id, level: 'high', likelihood: 4, impact: 4, status: 'open' };
const test: SecurityTest = {
  id: 'test', title: 'Verify integrity', precondition: '', targetComponent: 'Gateway', testSteps: [],
  expectedResult: '', source: 'manual', status: 'passed',
};
const requirement: ProductSecurityRequirement = {
  id: 'req', number: 1, revision: 1, title: 'Integrity', rationale: '', acceptanceCriteria: 'Tampering is detected', references: '', archived: false,
  ownerUserId: null, owner: '', verificationMethod: '', implementationStatus: 'open',
};
const measure: Measure = { id: 'measure', riskId: risk.id, title: 'Protect firmware', status: 'mitigated' };

function node(id: string, data: Partial<DiagramNode['data']>): DiagramNode {
  return { id, type: 'software', position: { x: 0, y: 0 }, data: { label: id, ...data } };
}

describe('traceability gaps', () => {
  it('keeps duplicate diagram entries separate and evaluates each product requirement once', () => {
    const acceptance = { ...measure, id: 'acceptance', riskAccepted: true, securityRequirementIds: ['uncovered'] };
    const measures = [{ ...measure, securityTestIds: ['test'], securityRequirementIds: [requirement.id], evidenceLink: 'https://example.test/report' }, acceptance];
    const diagrams = [
      { id: 'a', name: 'Gateway', nodes: [node('same', { threats: [threat], risks: [risk], measures })] },
      { id: 'b', name: 'Sensor', nodes: [node('same', {
        threats: [threat], risks: [risk], securityTests: [test], measures: [{ ...measure, securityTestIds: ['test'] }],
      })] },
    ];
    const uncovered = { ...requirement, id: 'uncovered', number: 2, title: 'Uncovered requirement' };
    const before = collectTraceabilityReport(aggregateDiagram(diagrams[1].nodes, [], [requirement]), [requirement], today);
    expect(before.gaps.some(({ kind }) => kind === 'requirement-without-measure')).toBe(true);

    expect(collectProductTraceabilityReport(diagrams, [requirement, uncovered], [], today).gaps).toMatchObject([
      { kind: 'implemented-without-verification', id: 'measure', verification: 'missing', diagram: { id: 'a', label: 'Gateway' } },
      { kind: 'risk-without-test', id: 'risk', diagram: { id: 'a', label: 'Gateway' } },
      { kind: 'measure-without-evidence', id: 'measure', diagram: { id: 'b', label: 'Sensor' } },
      { kind: 'requirement-without-measure', id: 'uncovered' },
    ]);
  });

  it('finds gaps before a measure exists and leaves out draft threats and archived requirements', () => {
    const requirements = [requirement, { ...requirement, id: 'old', archived: true }];
    const nodes = [node('Gateway', {
      threats: [threat, { ...threat, id: 'unrated' }, { ...threat, id: 'draft', draft: true }], risks: [risk],
    })];
    expect(collectTraceabilityReport(aggregateDiagram(nodes, [], requirements), requirements, today).gaps
      .map(({ kind, id }) => [kind, id])).toEqual([
      ['threat-without-risk', 'unrated'], ['high-risk-without-measure', 'risk'], ['risk-without-test', 'risk'],
      ['requirement-without-measure', 'req'],
    ]);
  });

  it('resolves tests and risks within their component and retains the linked requirement for incomplete evidence', () => {
    const requirements = [requirement];
    const nodes = [
      node('Gateway', { threats: [threat], risks: [risk], measures: [{ ...measure, securityTestIds: ['test'], securityRequirementIds: ['req'] }] }),
      node('Sensor', { threats: [threat], risks: [risk], securityTests: [test], measures: [
        { ...measure, evidenceFiles: [{ id: 'file', name: 'Report' }], securityTestIds: ['test'] },
      ] }),
    ];
    const { gaps } = collectTraceabilityReport(aggregateDiagram(nodes, [], requirements), requirements, today);
    expect(gaps).toHaveLength(3);
    expect(gaps).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'implemented-without-verification', component: { id: 'Gateway', label: 'Gateway' }, verification: 'missing' }),
      expect.objectContaining({ kind: 'measure-without-evidence', requirements }),
      expect.objectContaining({ kind: 'risk-without-test', component: { id: 'Gateway', label: 'Gateway' } }),
    ]));
  });

  it('distinguishes existing tests with failed CI results from missing test links and accepts uploaded evidence', () => {
    const nodes = [node('Gateway', {
      threats: [threat], risks: [risk], securityTests: [{ ...test, ciSource: 'sast' }],
      measures: [{ ...measure, evidenceFiles: [{ id: 'file', name: 'Report' }], securityTestIds: ['test'] }],
    })];
    const summary = aggregateDiagram(nodes, [{ source: 'sast', result: 'findings' }]);
    expect(collectTraceabilityReport(summary, [], today).gaps).toMatchObject([
      { kind: 'implemented-without-verification', verification: 'failed' },
    ]);
    expect(collectTraceabilityReport(aggregateDiagram(nodes, [{ source: 'sast', result: 'ok' }]), [], today).gaps).toEqual([]);
  });

  it('excludes valid acceptances from treatment gaps and includes expired or undocumented ones', () => {
    const accepted = { ...measure, status: 'risk-accepted' as const, acceptedBy: 'Reviewer', acceptanceReason: 'Documented decision' };
    const throughDate = { ...risk, acceptedBy: 'Reviewer', acceptanceExpiresOn: today };
    expect(collectTraceabilityReport(aggregateDiagram([node('A', { threats: [threat], risks: [throughDate] })]), [], today).gaps).toEqual([]);
    expect(collectTraceabilityReport(aggregateDiagram([node('A', { threats: [threat], risks: [risk], measures: [accepted] })]), [], today).gaps).toEqual([]);
    const expired = { ...throughDate, acceptanceExpiresOn: '2026-07-25' };
    for (const data of [{ risks: [expired], measures: [accepted] }, { risks: [risk], measures: [{ ...accepted, acceptanceReason: '' }] }]) {
      const summary = aggregateDiagram([node('A', { ...data, threats: [threat] })]);
      expect(collectTraceabilityReport(summary, [], today).gaps.map(({ kind }) => kind)).toEqual([
        'high-risk-without-measure', 'risk-without-test',
      ]);
    }
  });

  it('counts coverage using applicable risks, verified measures and unique product requirements', () => {
    const residualRisk = { likelihood: 1, impact: 3, rationale: 'Restricted input', assessedBy: 'Reviewer', assessedAt: today } as const;
    const assessed = { ...risk, assetIds: ['asset'], residualRisk };
    const assets = [{ id: 'asset', name: 'Firmware', category: 'data' }] as const;
    const verified = { ...measure, securityTestIds: ['test'], securityRequirementIds: ['req'] };
    const unlinked = { ...requirement, id: 'unlinked', number: 2 };
    const archived = { ...requirement, id: 'archive', number: 3, archived: true };
    const diagrams = [
      { id: 'a', name: 'Gateway', nodes: [node('same', {
        threats: [threat, { ...threat, id: 'accepted' }, { ...threat, id: 'draft', draft: true }],
        assets: [...assets],
        risks: [assessed, { ...risk, id: 'accepted', threatId: 'accepted', acceptedBy: 'Reviewer', acceptanceExpiresOn: today }],
        securityTests: [test],
        measures: [{ ...verified, evidenceFiles: [{ id: 'available', name: 'Verified report' }] }, {
          ...measure, id: 'acceptance', riskId: 'accepted', status: 'risk-accepted', securityRequirementIds: ['unlinked'],
        }],
      })] },
      { id: 'b', name: 'Sensor', nodes: [node('same', {
        threats: [threat, { ...threat, id: 'expired' }, { ...threat, id: 'unrated' }],
        assets: [...assets],
        risks: [assessed, { ...risk, id: 'expired', threatId: 'expired', acceptedBy: 'Reviewer', acceptanceExpiresOn: '2026-07-25' }],
        securityTests: [test, { ...test, id: 'pipeline', ciSource: 'sast' }],
        measures: [verified, {
          ...measure, id: 'pending', status: 'open', securityTestIds: ['missing'], securityRequirementIds: ['archive'],
        }, { ...measure, id: 'failed', riskId: undefined, securityTestIds: ['pipeline'], evidenceLink: 'https://example.test/report' }],
      })] },
    ];
    const requirements = [requirement, unlinked, archived];
    const ci = [{ source: 'sast', result: 'findings' }];
    const { coverage } = collectProductTraceabilityReport(diagrams, requirements, ci, today);
    expect(coverage).toEqual({
      ratedThreats: { covered: 4, total: 5 },
      highRisksWithMeasures: { covered: 2, total: 3 },
      requirementsWithMeasures: { covered: 1, total: 2 },
      measuresWithTests: { covered: 3, total: 4 },
      measuresWithEvidence: { covered: 2, total: 4 },
      verifiedImplementedMeasures: { covered: 2, total: 3 },
      residualRisksWithVerifiedMeasures: { covered: 1, total: 2 },
      completeRiskChains: { covered: 1, total: 3 },
    });

    const diagram = collectTraceabilityReport(aggregateDiagram(diagrams[0].nodes, ci, requirements), requirements, today);
    expect(diagram.coverage.completeRiskChains).toEqual({ covered: 1, total: 1 });
    expect(diagram.coverage.measuresWithTests).toEqual({ covered: 1, total: 1 });
  });

  it('reports an empty denominator when no entries are applicable', () => {
    const { coverage } = collectProductTraceabilityReport([], [{ ...requirement, archived: true }], [], today);
    expect(Object.values(coverage).every(({ total, covered }) => total === 0 && covered === 0)).toBe(true);
  });
});
