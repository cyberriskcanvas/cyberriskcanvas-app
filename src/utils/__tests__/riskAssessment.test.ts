import { describe, expect, it } from 'vitest';
import type { DiagramNode, Measure, Risk } from '@/types';
import { clearRiskAcceptance } from '../riskPlanning';
import { readRiskDecisionEvidence } from '../riskDecisionEvidence';
import {
  applyRiskEdit, calcRiskLevel, parseRiskEdit, parseRiskMeasureDraft, preserveRiskEdits, preserveScopedRisk, readRiskAssessmentTarget, riskAssessmentHref, riskEditValues,
} from '../riskAssessment';

const original: Risk = {
  id: 'risk-1', threatId: 'threat-1', likelihood: 4, impact: 4, level: 'high', status: 'open',
  acceptedBy: 'Reviewer', acceptanceDate: '2026-01-01', acceptanceReason: 'Prior decision', acceptedByProfile: true,
};
const assessor = { assessedBy: 'Engineer', assessedAt: '2026-07-12T10:00:00Z' };

describe('risk assessment links', () => {
  it('round-trips the exact component, risk and working version', () => {
    const target = { diagramId: 'diagram/a', componentId: 'Wächter / 1', riskId: 'risk & #1' };
    const url = new URL(riskAssessmentHref(target, 'version+2'), 'https://example.test');
    expect(url.pathname).toBe('/diagram/diagram%2Fa');
    expect(url.searchParams.get('tab')).toBe('assessment');
    expect(readRiskAssessmentTarget(url.searchParams.get('component'), url.searchParams.get('risk'), url.searchParams.get('version')))
      .toEqual({ componentId: target.componentId, riskId: target.riskId, versionId: 'version+2' });
  });

  it('requires a single valid ID for each selection', () => {
    expect(readRiskAssessmentTarget('component', ['risk', 'other'], 'version')).toBeNull();
    expect(readRiskAssessmentTarget('component', 'risk', null)).toBeNull();
    expect(readRiskAssessmentTarget('x'.repeat(201), 'risk', 'version')).toBeNull();
  });
});

describe('parseRiskEdit', () => {
  it('accepts existing risks without a residual assessment', () => {
    const edit = riskEditValues(original);
    expect(parseRiskEdit(edit)).toEqual({
      likelihood: 4, impact: 4, status: 'open', residualRisk: null, targetRisk: null,
      planning: { ownerUserId: null, acceptanceExpiresOn: null, reviewDueOn: null },
      requirementIds: [], assetIds: [], decisionEvidence: { residual: [], acceptance: [] },
    });
  });

  it('normalizes links and distinguishes erasing links from omitting the field', () => {
    const edit = { likelihood: 4, impact: 4, status: 'open', residualRisk: null };
    expect(parseRiskEdit(edit)).not.toHaveProperty('requirementIds');
    expect(parseRiskEdit({ ...edit, requirementIds: [] })).toHaveProperty('requirementIds', []);
    expect(parseRiskEdit({ ...edit, requirementIds: ['second', 'first', 'second'] })?.requirementIds).toEqual(['first', 'second']);
    expect(parseRiskEdit({ ...edit, requirementIds: [null] })).toBeNull();
    expect(parseRiskEdit(edit)).not.toHaveProperty('assetIds');
    expect(parseRiskEdit({ ...edit, assetIds: ['second', 'first', 'second'] })?.assetIds).toEqual(['first', 'second']);
    expect(parseRiskEdit({ ...edit, assetIds: [''] })).toBeNull();
    expect(parseRiskEdit(edit)).not.toHaveProperty('decisionEvidence');
    expect(parseRiskEdit({ ...edit, decisionEvidence: { residual: ['z', 'a', 'z'], acceptance: [] } })?.decisionEvidence)
      .toEqual({ residual: ['a', 'z'], acceptance: [] });
    expect(parseRiskEdit({ ...edit, decisionEvidence: { residual: [], acceptance: [null] } })).toBeNull();
  });

  it('rejects invalid ratings, statuses, and a missing residual rationale', () => {
    const edit = riskEditValues(original);
    expect(parseRiskEdit({ ...edit, likelihood: 2.5 })).toBeNull();
    expect(parseRiskEdit({ ...edit, status: 'risk-accepted' })).toBeNull();
    expect(parseRiskEdit({ ...edit, residualRisk: { likelihood: 1, impact: 4, rationale: '  ' } })).toBeNull();
  });

  it('normalizes the rationale and ignores client-supplied assessment metadata', () => {
    const edit = riskEditValues(original);
    expect(parseRiskEdit({
      ...edit, residualRisk: { likelihood: 1, impact: 4, rationale: ' Verified controls. ', assessedBy: 'Other user' },
    })?.residualRisk).toEqual({ likelihood: 1, impact: 4, rationale: 'Verified controls.' });
  });

  it('accepts a target without a rationale and distinguishes removal from older inputs', () => {
    const oldInput = { likelihood: 4, impact: 4, status: 'open', residualRisk: null };
    expect(parseRiskEdit(oldInput)).not.toHaveProperty('targetRisk');
    expect(parseRiskEdit({ ...oldInput, targetRisk: null })).toHaveProperty('targetRisk', null);
    expect(parseRiskEdit({ ...oldInput, targetRisk: { likelihood: 2, impact: 3 } })?.targetRisk)
      .toEqual({ likelihood: 2, impact: 3, rationale: '' });
    expect(parseRiskEdit({ ...oldInput, targetRisk: { likelihood: 0, impact: 3 } })).toBeNull();
    expect(parseRiskEdit({ ...oldInput, targetRisk: { likelihood: 1, impact: 3, rationale: 'x'.repeat(2001) } })).toBeNull();
  });
});

describe('applyRiskEdit', () => {
  it('records a residual rating separately and clears the previous acceptance', () => {
    const edit = { ...riskEditValues(original), residualRisk: { likelihood: 1 as const, impact: 4 as const, rationale: 'Controls tested.' } };
    const updated = applyRiskEdit(original, edit, assessor);
    expect(updated).toMatchObject({
      likelihood: 4, impact: 4, level: 'high', residualRisk: { ...edit.residualRisk, ...assessor }, assessmentRevision: 1,
    });
    expect(updated).not.toHaveProperty('acceptedBy');
    expect(updated).not.toHaveProperty('acceptedByProfile');
    expect(calcRiskLevel(updated.residualRisk!.likelihood, updated.residualRisk!.impact)).toBe('low');
  });

  it('recomputes the initial rating and permits removing the residual assessment', () => {
    const previous: Risk = { ...original, residualRisk: { likelihood: 1, impact: 3, rationale: 'Initial test', ...assessor } };
    const updated = applyRiskEdit(previous, { ...riskEditValues(previous), likelihood: 5, residualRisk: null }, assessor);
    expect(updated.level).toBe('critical');
    expect(updated.assessmentRevision).toBe(1);
    expect(updated).not.toHaveProperty('residualRisk');
    expect(updated).not.toHaveProperty('acceptanceReason');
  });

  it('preserves assessment metadata and acceptance when only the status changes', () => {
    const previous: Risk = { ...original, residualRisk: { likelihood: 1, impact: 3, rationale: 'Initial test', ...assessor } };
    const updated = applyRiskEdit(previous, { ...riskEditValues(previous), status: 'in-progress' }, { ...assessor, assessedAt: 'later' });
    expect(updated).toEqual({ ...previous, status: 'in-progress', statusRevision: 1 });
  });

  it('secures the links to the current decisions through reassessment, revocation and stale canvas saves', () => {
    const previous: Risk = { ...original, residualRisk: { likelihood: 1, impact: 3, rationale: 'Initial test', ...assessor } };
    const linked = applyRiskEdit(previous, {
      ...riskEditValues(previous), decisionEvidence: { residual: ['report'], acceptance: ['approval'] },
    }, assessor);
    expect(linked.residualRisk).toEqual(previous.residualRisk);
    expect(linked.decisionEvidence).toEqual({ residual: ['report'], acceptance: ['approval'], revision: 1 });
    expect(preserveScopedRisk(previous, linked).decisionEvidence).toEqual(linked.decisionEvidence);

    const revoked = clearRiskAcceptance(linked);
    expect(readRiskDecisionEvidence(revoked)).toEqual({ residual: ['report'], acceptance: [] });
    expect(preserveScopedRisk(linked, revoked).acceptedBy).toBeUndefined();
    expect(preserveScopedRisk(linked, revoked).decisionEvidence?.acceptance).toEqual([]);

    const revised = applyRiskEdit(linked, { ...riskEditValues(linked), residualRisk: null }, assessor);
    expect(revised.decisionEvidence).toEqual({ residual: [], acceptance: [], revision: 2 });
    expect(preserveScopedRisk(linked, revised).residualRisk).toBeUndefined();
  });

  it('edits or removes the target independently of the actual assessments and acceptance', () => {
    const targetRisk = { likelihood: 1 as const, impact: 3 as const, rationale: 'Planned restriction' };
    const residualRisk = { likelihood: 2 as const, impact: 3 as const, rationale: 'Observed outcome', ...assessor };
    const previous = { ...original, residualRisk };
    const planned = applyRiskEdit(previous, { ...riskEditValues(previous), targetRisk }, assessor);
    expect(planned).toEqual({ ...previous, targetRisk, targetRiskRevision: 1 });
    const cleared = applyRiskEdit(planned, { ...riskEditValues(planned), targetRisk: null }, assessor);
    expect(cleared).toEqual({ ...previous, targetRiskRevision: 2 });
  });

  it('keeps the owner and review date after reassessment and protects the cleared acceptance from a stale canvas', () => {
    const planning = { ownerUserId: 'owner-1', acceptanceExpiresOn: '2026-07-26', reviewDueOn: '2026-07-29' };
    const planned = applyRiskEdit(original, { ...riskEditValues(original), planning }, assessor, 'Engineer');
    expect(preserveScopedRisk(original, planned)).toMatchObject({
      ...planning, owner: 'Engineer', planningRevision: 1, acceptedBy: 'Reviewer',
    });
    const reassessed = applyRiskEdit(planned, { ...riskEditValues(planned), impact: 3 }, assessor);
    expect(reassessed).toMatchObject({ ownerUserId: 'owner-1', owner: 'Engineer', reviewDueOn: '2026-07-29', planningRevision: 2 });
    expect(reassessed).not.toHaveProperty('acceptanceExpiresOn');
    const merged = preserveScopedRisk(planned, reassessed);
    expect(merged).not.toHaveProperty('acceptedBy');
    expect(merged.acceptanceExpiresOn).toBeUndefined();
  });
});

it('preserves the latest target or removal across stale canvas updates', () => {
  const targetRisk = { likelihood: 2 as const, impact: 3 as const, rationale: '' };
  const node = (risk: Risk): DiagramNode => ({ id: 'component', type: 'software', position: { x: 0, y: 0 }, data: { label: 'Gateway', risks: [risk] } });
  const incoming = node({ ...original, status: 'mitigated' });
  const withTarget = node({ ...original, targetRisk, targetRiskRevision: 1 });
  const merged = preserveRiskEdits([incoming], [withTarget]);
  expect(merged[0].data.risks?.[0]).toMatchObject({ status: 'mitigated', targetRisk, targetRiskRevision: 1 });
  expect(preserveRiskEdits([withTarget], [node({ ...original, targetRiskRevision: 2 })])[0].data.risks?.[0])
    .toMatchObject({ targetRisk: undefined, targetRiskRevision: 2 });
});

it('preserves risk links and unlinking across stale canvas updates without resetting acceptance', () => {
  const linked = applyRiskEdit(original, { ...riskEditValues(original), requirementIds: ['req-1'], assetIds: ['asset-1'] }, assessor);
  expect(preserveScopedRisk(original, linked)).toEqual(linked);
  expect(linked.acceptedBy).toBe(original.acceptedBy);
  const unlinked = applyRiskEdit(linked, { ...riskEditValues(linked), requirementIds: [], assetIds: [] }, assessor);
  expect(preserveRiskEdits(
    [{ id: 'c', type: 'software', position: { x: 0, y: 0 }, data: { label: 'G', risks: [linked] } }],
    [{ id: 'c', type: 'software', position: { x: 0, y: 0 }, data: { label: 'G', risks: [unlinked] } }],
  )[0].data.risks?.[0]).toEqual(unlinked);
  expect(unlinked.requirementLinksRevision).toBe(2);
  expect(unlinked.assetLinksRevision).toBe(2);
});

it('accepts a bounded measure title and uses only the draft fields', () => {
  expect(parseRiskMeasureDraft({ id: 'm1', title: '  Confirm audit events ', status: 'mitigated' }))
    .toEqual({ id: 'm1', title: 'Confirm audit events' });
  expect(parseRiskMeasureDraft({ id: 'm1', title: ' ' })).toBeNull();
  expect(parseRiskMeasureDraft({ id: 'm1', title: 'x'.repeat(201) })).toBeNull();
});

it('backfills only measures added after a canvas was last updated', () => {
  const older: Measure = { id: 'm1', title: 'Older measure', status: 'open', riskCreationRevision: 1 };
  const created: Measure = { id: 'm2', title: 'New measure', status: 'open', riskCreationRevision: 2, riskId: original.id };
  const node = (revision: number, measures: Measure[]): DiagramNode => ({
    id: 'api', type: 'software', position: { x: 0, y: 0 }, data: { label: 'API', riskMeasureRevision: revision, measures },
  });
  const saved = [node(2, [older, created])];
  const different: Measure = { id: 'manual', title: 'Manual measure', status: 'open' };
  const stale = node(1, [different]);
  expect(preserveRiskEdits([stale], saved)[0].data).toMatchObject({
    riskMeasureRevision: 2, measures: [different, created],
  });
  const current = node(2, []);
  expect(preserveRiskEdits([current], saved)[0]).toBe(current);
});

it('preserves residual risk, rating, status, and cleared acceptance across stale canvas updates', () => {
  const assessed = applyRiskEdit(original, {
    ...riskEditValues(original),
    likelihood: 2,
    impact: 5,
    status: 'in-progress',
    residualRisk: { likelihood: 1, impact: 3, rationale: 'Tested mitigation' },
  }, assessor);
  const merged = preserveScopedRisk(original, assessed);
  expect(merged).toMatchObject({
    likelihood: 2,
    impact: 5,
    level: 'medium',
    status: 'in-progress',
    assessmentRevision: 1,
    statusRevision: 1,
    residualRisk: { likelihood: 1, impact: 3, rationale: 'Tested mitigation', ...assessor },
  });
  expect(merged).not.toHaveProperty('acceptedBy');
  expect(merged).not.toHaveProperty('acceptedByProfile');

  const cleared = applyRiskEdit(assessed, { ...riskEditValues(assessed), residualRisk: null }, assessor);
  expect(preserveScopedRisk(assessed, cleared)).toMatchObject({
    assessmentRevision: 2,
    residualRisk: undefined,
  });
});

it('keeps cleared acceptance when a stale canvas arrives after reassessment without planning fields', () => {
  const reassessed: Risk = {
    ...original,
    impact: 3,
    level: 'high',
    assessmentRevision: 1,
    acceptedBy: undefined,
    acceptanceDate: undefined,
    acceptanceReason: undefined,
    acceptedByProfile: undefined,
  };
  expect(reassessed.planningRevision).toBeUndefined();
  const merged = preserveScopedRisk(original, reassessed);
  expect(merged).not.toHaveProperty('acceptedBy');
  expect(merged).not.toHaveProperty('acceptedByProfile');
});
