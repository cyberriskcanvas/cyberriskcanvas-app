import { describe, expect, it } from 'vitest';
import type { DiagramNode, Risk } from '@/types';
import {
  applyRiskPlanningUpdates, parseBulkRiskPlanning, planBulkRiskUpdates, riskPlanningSnapshot,
} from '../bulkRiskPlanning';

const risk: Risk = {
  id: 'risk-1', threatId: 'threat-1', likelihood: 2, impact: 3, level: 'medium', status: 'open',
  owner: 'Legacy name', reviewDueOn: '2027-01-02', acceptedBy: 'Reviewer',
  acceptanceExpiresOn: '2027-02-02',
};
const node = (id: string, entry: Risk): DiagramNode => ({
  id, type: 'software', position: { x: 0, y: 0 }, data: { label: id, risks: [entry] },
});
const select = (componentId: string, entry = risk) => ({
  componentId, riskId: entry.id, expected: riskPlanningSnapshot(entry),
});

describe('bulk risk planning', () => {
  it('updates risks across components and clears legacy free-text owners', () => {
    const nodes = [node('a', risk), node('b', risk)];
    const result = planBulkRiskUpdates(nodes, [select('a'), select('b')], {
      ownerUserId: null, reviewDueOn: '2027-03-01',
    });
    expect(result.status).toBe('saved');
    if (result.status !== 'saved') return;
    // The collaboration payload also needs to convey cleared values after JSON serialization.
    const updated = applyRiskPlanningUpdates(nodes, JSON.parse(JSON.stringify(result.updates)));
    expect(updated.map((entry) => entry.data.risks?.[0])).toEqual(Array(2).fill({
      ...risk, owner: undefined, ownerUserId: undefined, reviewDueOn: '2027-03-01', planningRevision: 1,
    }));
  });

  it('keeps unspecified values and skips risks whose values already match', () => {
    const assigned = { ...risk, owner: 'New owner', ownerUserId: 'member', planningRevision: 2 };
    const nodes = [node('a', risk), node('b', assigned)];
    expect(planBulkRiskUpdates(nodes, [select('a'), select('b', assigned)], { ownerUserId: 'member' }, 'New owner'))
      .toEqual({ status: 'saved', updates: [{
        componentId: 'a', riskId: risk.id,
        plan: { owner: 'New owner', ownerUserId: 'member', reviewDueOn: risk.reviewDueOn, planningRevision: 1 },
      }] });
  });

  it('keeps a legacy owner when clearing the review date alone', () => {
    expect(planBulkRiskUpdates([node('a', risk)], [select('a')], { reviewDueOn: null })).toEqual({
      status: 'saved', updates: [{
        componentId: 'a', riskId: risk.id,
        plan: { owner: risk.owner, ownerUserId: null, reviewDueOn: null, planningRevision: 1 },
      }],
    });
  });

  it('reports all changed or removed risks without returning any updates', () => {
    const nodes = [node('a', risk), node('b', { ...risk, status: 'mitigated' })];
    expect(planBulkRiskUpdates(nodes, [select('a'), select('b'), select('removed')], { reviewDueOn: null })).toEqual({
      status: 'conflict', conflicts: [
        { componentId: 'b', riskId: risk.id }, { componentId: 'removed', riskId: risk.id },
      ],
    });
  });

  it('compares snapshots independent of JSON object key order', () => {
    const reordered = Object.fromEntries(Object.entries(risk).reverse()) as unknown as Risk;
    expect(riskPlanningSnapshot(reordered)).toBe(riskPlanningSnapshot(risk));
  });

  it('does not apply an older planning update over a newer one', () => {
    const current = { ...risk, planningRevision: 3 };
    const nodes = [node('a', current)];
    expect(applyRiskPlanningUpdates(nodes, [{
      componentId: 'a', riskId: risk.id, plan: { owner: null, ownerUserId: null, reviewDueOn: null, planningRevision: 2 },
    }])[0].data.risks?.[0]).toBe(current);
  });

  it('rejects duplicate targets, impossible dates and empty changes', () => {
    const selection = [select('a')];
    const request = { diagramId: 'd', versionId: 'v', selection, changes: { reviewDueOn: null } };
    expect(parseBulkRiskPlanning(request)).toMatchObject({ selection, changes: { reviewDueOn: null } });
    expect(parseBulkRiskPlanning({ ...request, selection: [...selection, ...selection] })).toBeNull();
    expect(parseBulkRiskPlanning({ ...request, changes: { reviewDueOn: '2027-02-29' } })).toBeNull();
    expect(parseBulkRiskPlanning({ ...request, changes: {} })).toBeNull();
  });
});
