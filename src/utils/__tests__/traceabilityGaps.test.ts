import { describe, expect, it } from 'vitest';
import type { DiagramNode, Measure, Risk, SecurityTest } from '@/types';
import { aggregateDiagram } from '../aggregateDiagram';
import type { ProductSecurityRequirement } from '../productSecurityRequirements';
import { collectProductTraceabilityGaps, collectTraceabilityGaps } from '../traceabilityGaps';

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
    const before = collectTraceabilityGaps(aggregateDiagram(diagrams[1].nodes, [], [requirement]), [requirement], today);
    expect(before.some(({ kind }) => kind === 'requirement-without-measure')).toBe(true);

    expect(collectProductTraceabilityGaps(diagrams, [requirement, uncovered], [], today)).toMatchObject([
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
    expect(collectTraceabilityGaps(aggregateDiagram(nodes, [], requirements), requirements, today)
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
    const gaps = collectTraceabilityGaps(aggregateDiagram(nodes, [], requirements), requirements, today);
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
    expect(collectTraceabilityGaps(summary, [], today)).toMatchObject([
      { kind: 'implemented-without-verification', verification: 'failed' },
    ]);
    expect(collectTraceabilityGaps(aggregateDiagram(nodes, [{ source: 'sast', result: 'ok' }]), [], today)).toEqual([]);
  });

  it('excludes valid acceptances from treatment gaps and includes expired or undocumented ones', () => {
    const accepted = { ...measure, status: 'risk-accepted' as const, acceptedBy: 'Reviewer', acceptanceReason: 'Documented decision' };
    const throughDate = { ...risk, acceptedBy: 'Reviewer', acceptanceExpiresOn: today };
    expect(collectTraceabilityGaps(aggregateDiagram([node('A', { threats: [threat], risks: [throughDate] })]), [], today)).toEqual([]);
    expect(collectTraceabilityGaps(aggregateDiagram([node('A', { threats: [threat], risks: [risk], measures: [accepted] })]), [], today)).toEqual([]);
    const expired = { ...throughDate, acceptanceExpiresOn: '2026-07-25' };
    for (const data of [{ risks: [expired], measures: [accepted] }, { risks: [risk], measures: [{ ...accepted, acceptanceReason: '' }] }]) {
      const summary = aggregateDiagram([node('A', { ...data, threats: [threat] })]);
      expect(collectTraceabilityGaps(summary, [], today).map(({ kind }) => kind)).toEqual([
        'high-risk-without-measure', 'risk-without-test',
      ]);
    }
  });
});
