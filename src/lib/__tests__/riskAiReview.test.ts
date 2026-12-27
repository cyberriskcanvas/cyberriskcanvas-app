import { describe, expect, it } from 'vitest';
import type { NodeData, Risk } from '@/types';
import { readRiskReviewPoint, riskReviewContext, riskReviewSources } from '../riskAiReview';

const risk: Risk = {
  id: 'risk-id', threatId: 'threat-id', likelihood: 4, impact: 4, level: 'negligible', status: 'open',
  targetRisk: { likelihood: 2, impact: 4, rationale: 'After planned treatment' },
  residualRisk: { likelihood: 3, impact: 4, rationale: 'After initial work', assessedBy: 'internal-person', assessedAt: '2027-01-02' },
  decisionEvidence: { residual: ['private-file-a', 'private-file-b'], acceptance: [], revision: 1 },
  owner: 'private-owner',
};
const data: NodeData = {
  label: 'Controller',
  threats: [{ id: 'threat-id', name: 'Loss of availability', stride: 'D' }],
  measures: [
    { id: 'measure-z', riskId: risk.id, title: 'Review evidence', status: 'open' },
    { id: 'measure-a', riskId: risk.id, title: 'Check restoration', status: 'mitigated' },
    { id: 'unlinked', title: 'Private unrelated measure', status: 'open' },
  ],
};

describe('risk AI review', () => {
  it('derives the existing score bands and distinguishes the planned and observed stages', () => {
    const { facts } = riskReviewContext(data, risk, new Set(['private-file-a']));
    expect(facts.assessments.initial.rating).toMatchObject({ likelihood: 4, impact: 4, level: 'high' });
    expect(facts.assessments.target.rating).toMatchObject({ level: 'medium', rationale: 'After planned treatment' });
    expect(facts.assessments.residual.rating).toMatchObject({ level: 'high', rationale: 'After initial work' });
    expect(facts.evidence.residual).toEqual({ linked: 2, available: 1 });
    expect(facts.measures.map(({ ref, title }) => [ref, title])).toEqual([['M1', 'Check restoration'], ['M2', 'Review evidence']]);
    expect(JSON.stringify(facts)).not.toMatch(/private-file|internal-person|private-owner|Private unrelated measure|measure-a/);
    expect(riskReviewContext(data, { ...risk, residualRisk: undefined }, new Set()).facts.assessments.residual.rating).toBeNull();
  });

  it('tracks replacement of available evidence even when its count is unchanged', () => {
    const first = riskReviewContext(data, risk, new Set(['private-file-a']));
    const second = riskReviewContext(data, risk, new Set(['private-file-b']));
    expect(first.facts).toEqual(second.facts);
    expect(first.identifiers).not.toEqual(second.identifiers);
  });

  it('accepts only citations to supplied facts and keeps the response advisory', () => {
    const context = riskReviewContext(data, risk, new Set());
    const sources = riskReviewSources(context);
    const point = { area: 'treatment', observation: 'One measure is open.', nextStep: 'Check the evidence.', sources: ['M2', 'R'] };
    expect(readRiskReviewPoint({ ...point, newLikelihood: 1 }, sources)).toEqual(point);
    expect(readRiskReviewPoint({ ...point, sources: ['M9'] }, sources)).toBeNull();
  });
});
