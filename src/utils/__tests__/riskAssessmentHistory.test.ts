import { expect, it } from 'vitest';
import type { DiagramNode, Risk } from '@/types';
import { riskAssessmentChanges } from '../riskAssessmentHistory';

const risk: Risk = { id: 'risk', threatId: 'threat', level: 'medium', status: 'open', likelihood: 3, impact: 3 };
function node(id: string, value: Risk): DiagramNode {
  return { id, type: 'software', position: { x: 0, y: 0 }, data: { label: id, risks: [value] } };
}

it('records all three assessment values for the exact component and risk', () => {
  const prior = [node('one', risk), node('two', risk)];
  const rated: Risk = { ...risk, impact: 4, targetRisk: { likelihood: 1, impact: 4, rationale: '  Expected controls ' },
    residualRisk: { likelihood: 2, impact: 4, rationale: 'Proof reviewed', assessedBy: 'Sam', assessedAt: '2027-01-01' } };
  expect(riskAssessmentChanges(prior, [node('one', rated), prior[1]])).toMatchObject([
    { componentId: 'one', riskId: 'risk', before: { original: { likelihood: 3, impact: 3 }, target: null, residual: null },
      after: { original: { likelihood: 3, impact: 4 }, target: { likelihood: 1, impact: 4, rationale: 'Expected controls' },
        residual: { likelihood: 2, impact: 4, rationale: 'Proof reviewed' } } },
  ]);
});

it('records additions and removals and skips unchanged ratings and unrelated maintenance', () => {
  const prior = [node('one', risk), node('two', risk)];
  const next = [node('one', { ...risk, owner: 'New owner', status: 'mitigated' }), node('three', risk)];
  expect(riskAssessmentChanges(prior, next)).toMatchObject([
    { componentId: 'three', before: null, after: { original: { likelihood: 3, impact: 3 } } },
    { componentId: 'two', after: null, before: { original: { likelihood: 3, impact: 3 } } },
  ]);
  expect(riskAssessmentChanges(next, next)).toEqual([]);
});
