import { describe, expect, it } from 'vitest';
import type { DiagramNode, Risk, Threat } from '@/types';
import { preserveScopedRisk } from '../riskAssessment';
import { formulaCell, parseRiskImportRows, planRiskImport, readRiskImportSheet, type RiskImportRow } from '../riskSpreadsheet';

const threat: Threat = { id: 'threat', name: 'Änderung', stride: 'T' };
const risk: Risk = {
  id: 'risk', threatId: threat.id, status: 'open', likelihood: 3, impact: 4, level: 'high',
  owner: 'Legacy owner', acceptedBy: 'Reviewer', acceptanceExpiresOn: '2027-02-01', assetIds: ['asset'],
};
const node: DiagramNode = {
  id: 'component', type: 'software', position: { x: 0, y: 0 },
  data: { label: 'Steuerung', threats: [threat], risks: [risk] },
};
const make = (cells: RiskImportRow['cells'], line = 2): RiskImportRow => ({ line, cells });

describe('risk workbook rows', () => {
  it('uses the worksheet column names and retains the physical row number after a gap', () => {
    const date = new Date('2027-03-04T00:00:00Z');
    expect(readRiskImportSheet([
      ['Component', 'Status', 'Threat', 'Review date'], [], ['Steuerung', 'open', 'Änderung', date],
    ])).toEqual({ rows: [make({ Component: 'Steuerung', Status: 'open', Threat: 'Änderung', 'Review date': '2027-03-04' }, 3)] });
  });

  it('rejects duplicate column headings and reports formula cells by row', () => {
    expect(readRiskImportSheet([['Component', 'Threat', 'Status', ' status ']])).toEqual({ error: 'invalid-header' });
    const parsed = readRiskImportSheet([['Component', 'Threat', 'Likelihood'], ['Steuerung', 'Änderung', formulaCell]]);
    expect(parsed.rows?.[0]).toMatchObject({ line: 2, hasFormula: true });
    expect(planRiskImport([node], parsed.rows ?? [], []).rows[0]).toMatchObject({ issues: ['formula-cell'] });
    expect(parseRiskImportRows([make({ Status: 'open' }), make({ Status: 'open' })])).toBeNull();
  });
});

describe('risk import preview', () => {
  it('pairs unchanged exported rows with their specific risk', () => {
    const result = planRiskImport([node], [make({
      'Component ID': node.id, Component: 'Old name', 'Threat ID': threat.id, 'Risk ID': risk.id,
      Likelihood: '3', Impact: '4', Status: 'open',
    })], []);
    expect(result.rows[0]).toMatchObject({ action: 'unchanged', resetsAcceptance: false });
    expect(result.changes[0].risk).toEqual(risk);
  });

  it('handles unique names and preserves a legacy owner and links when reassessing', () => {
    const result = planRiskImport([node], [make({
      Component: 'steuerung', Threat: 'a\u0308nderung', Likelihood: '5', 'Review date': '2027-04-04',
    })], []);
    expect(result.rows[0]).toMatchObject({ action: 'update', resetsAcceptance: true });
    const updated = result.changes[0].risk;
    expect(updated).toMatchObject({
      likelihood: 5, impact: 4, level: 'critical', assessmentRevision: 1, owner: risk.owner,
      reviewDueOn: '2027-04-04', assetIds: ['asset'],
    });
    expect(updated.acceptedBy).toBeUndefined();
    expect(preserveScopedRisk(risk, updated)).toMatchObject({ likelihood: 5, assessmentRevision: 1 });
    expect(preserveScopedRisk(risk, updated).acceptedBy).toBeUndefined();
  });

  it('reports both duplicate rows even when one uses IDs and the other uses names', () => {
    const result = planRiskImport([node], [
      make({ 'Component ID': node.id, 'Risk ID': risk.id, Status: 'mitigated' }),
      make({ Component: 'Steuerung', Threat: 'Änderung', Status: 'open' }, 3),
      make({ Component: 'Unknown', Threat: 'Änderung', Status: 'open' }, 4),
    ], []);
    expect(result.rows).toMatchObject([
      { line: 2, issues: ['duplicate-target'] },
      { line: 3, issues: ['duplicate-target'] },
      { line: 4, issues: ['component-missing'] },
    ]);
    expect(result.changes).toEqual([]);
  });

  it('requires explicit IDs for ambiguous components, threats and risks', () => {
    const duplicate = { ...node, id: 'duplicate' };
    const identical = [{ ...node, data: { ...node.data, threats: [threat, { ...threat, id: 'different' }] } }];
    const multiple = [{ ...node, data: { ...node.data, risks: [risk, { ...risk, id: 'different' }] } }];
    const row = make({ Component: 'Steuerung', Threat: 'Änderung', Status: 'open' });
    expect(planRiskImport([node, duplicate], [row], []).rows[0]).toMatchObject({ issues: ['component-ambiguous'] });
    expect(planRiskImport(identical, [row], []).rows[0]).toMatchObject({ issues: ['threat-ambiguous'] });
    expect(planRiskImport(multiple, [row], []).rows[0]).toMatchObject({ issues: ['risk-ambiguous'] });
  });

  it('validates fields and does not create risks for unconfirmed threats', () => {
    const confirmed = { ...node, data: { ...node.data, risks: [] } };
    const draft = { ...confirmed, data: { ...confirmed.data, threats: [{ ...threat, draft: true }] } };
    const row = make({ 'Component ID': node.id, 'Threat ID': threat.id, Likelihood: '1', Impact: '2' });
    expect(planRiskImport([confirmed], [row], []).rows[0]).toMatchObject({ action: 'create', before: null });
    expect(planRiskImport([draft], [row], []).rows[0]).toMatchObject({ issues: ['threat-draft'] });
    expect(planRiskImport([confirmed], [make({
      ...row.cells, Likelihood: '1e0', Status: 'accepted', 'Owner ID': 'bad', 'Review date': '2027-02-29',
    })], []).rows[0]).toMatchObject({ issues: ['invalid-likelihood', 'invalid-status', 'invalid-owner', 'invalid-date'] });
  });

  it('clears or assigns an owner and review date explicitly', () => {
    const result = planRiskImport([node], [make({
      'Component ID': node.id, 'Risk ID': risk.id, 'Owner ID': '-', 'Review date': '2027-03-01',
    })], []);
    expect(result.changes[0].risk).toMatchObject({ planningRevision: 1, reviewDueOn: '2027-03-01' });
    expect(result.changes[0].risk.owner).toBeUndefined();
    const assigned = planRiskImport([node], [make({
      'Component ID': node.id, 'Risk ID': risk.id, 'Owner ID': 'member',
    })], [{ id: 'member', name: 'Project member', email: 'member@example.invalid' }]);
    expect(assigned.changes[0].risk).toMatchObject({ ownerUserId: 'member', owner: 'Project member' });
  });
});
