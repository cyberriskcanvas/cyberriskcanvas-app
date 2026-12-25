import { describe, expect, it } from 'vitest';
import type { DiagramNode, Risk } from '@/types';
import { aggregateDiagram } from '../aggregateDiagram';
import { nextRequirementNumber, parseRequirementDraft, readSecurityRequirements, requirementCode, risksByRequirement } from '../productSecurityRequirements';
import { collectRequirementTests, requirementTestKey } from '../requirementVerification';
import { collectRequirementRiskReferences } from '../requirementRiskReferences';

const draft = { title: ' Verify MFA ', rationale: 'Administrators manage the gateway.', acceptanceCriteria: 'MFA is enforced.', references: 'CRA ER.5', archived: false };
const archived = { ...draft, id: 'existing-id', number: 12, revision: 3, archived: true };

describe('product security requirements', () => {
  it('keeps risk references scoped to their diagrams and handles older diagrams without links', () => {
    const linked: Risk = {
      id: 'risk', threatId: 'threat', level: 'high', likelihood: 4, impact: 4, status: 'open',
      securityRequirementIds: ['req', 'req'],
    };
    const node: DiagramNode = {
      id: 'api', type: 'software', position: { x: 0, y: 0 },
      data: { label: 'API', threats: [{ id: 'threat', name: 'Incorrect access decision', stride: 'S' }], risks: [linked] },
    };
    const references = collectRequirementRiskReferences([
      { id: 'design-a', name: 'Design A', nodes: [node, { ...node, type: 'note' }] },
      { id: 'design-b', name: 'Design B', nodes: [{ ...node, data: { ...node.data, threats: [] } }] },
      { id: 'legacy', name: 'Legacy', nodes: [{ ...node, data: { ...node.data, risks: [{ ...linked, securityRequirementIds: undefined }] } }] },
      { id: 'empty', name: 'Empty', nodes: null },
    ]);

    expect(risksByRequirement(references).get('req')).toMatchObject([
      { diagramId: 'design-a', diagramName: 'Design A', componentId: 'api', riskId: 'risk', riskLabel: 'Incorrect access decision' },
      { diagramId: 'design-b', diagramName: 'Design B', componentId: 'api', riskId: 'risk', riskLabel: 'risk' },
    ]);
  });

  it('distinguishes a partial update from clearing links and validates scoped references', () => {
    const link = { diagramId: 'diagram', componentId: 'gateway', testId: 'test' };
    expect(parseRequirementDraft(draft)).not.toHaveProperty('evidenceIds');
    expect(parseRequirementDraft({ ...draft, evidenceIds: [], testLinks: [] })).toMatchObject({ evidenceIds: [], testLinks: [] });
    expect(parseRequirementDraft({ ...draft, evidenceIds: ['report', 'report'], testLinks: [link, link] }))
      .toMatchObject({ evidenceIds: ['report'], testLinks: [link] });
    expect(parseRequirementDraft({ ...draft, testLinks: [{ ...link, componentId: '' }] })).toBeNull();
  });

  it('distinguishes same-ID tests across diagrams and resolves CI results against the selected version', () => {
    const nodes: DiagramNode[] = [{
      id: 'gateway', type: 'software', position: { x: 0, y: 0 },
      data: { label: 'Gateway', securityTests: [{
        id: 'test', title: 'Review controls', source: 'manual', ciSource: 'sast',
        status: 'passed', targetComponent: 'gateway', precondition: '', testSteps: [], expectedResult: '',
      }] },
    }];
    const diagrams = [{ id: 'a', name: 'A', nodes }, { id: 'b', name: 'B', nodes }];
    const recorded = collectRequirementTests(diagrams, [{ source: 'sast', result: 'findings' }]);
    expect(recorded.map(requirementTestKey)).toEqual(['["a","gateway","test"]', '["b","gateway","test"]']);
    expect(recorded.every(({ status }) => status === 'failed')).toBe(true);
    expect(collectRequirementTests(diagrams, null).every(({ status }) => status === 'unknown')).toBe(true);
  });
  it('validates and normalizes drafts', () => {
    expect(parseRequirementDraft(draft)?.title).toBe('Verify MFA');
    expect(parseRequirementDraft({ ...draft, acceptanceCriteria: ' ' })).toBeNull();
    expect(parseRequirementDraft({ ...draft, references: 'a'.repeat(501) })).toBeNull();
  });

  it('distinguishes omitted planning details from clearing them and validates the new fields', () => {
    expect(parseRequirementDraft(draft)).not.toHaveProperty('ownerUserId');
    expect(parseRequirementDraft(draft)).not.toHaveProperty('verificationMethod');
    expect(parseRequirementDraft({ ...draft, ownerUserId: null, verificationMethod: '  ' }))
      .toMatchObject({ ownerUserId: null, verificationMethod: '' });
    const assigned = parseRequirementDraft({
      ...draft, ownerUserId: 'owner', owner: 'Client input', verificationMethod: '  Review the test report. ',
    });
    expect(assigned).toMatchObject({ ownerUserId: 'owner', verificationMethod: 'Review the test report.' });
    expect(assigned).not.toHaveProperty('owner');
    expect(parseRequirementDraft({ ...draft, ownerUserId: '' })).toBeNull();
    expect(parseRequirementDraft({ ...draft, verificationMethod: 'a'.repeat(1001) })).toBeNull();
  });

  it('reads legacy entries without planning details and retains the owner name in releases', () => {
    expect(readSecurityRequirements([archived])[0]).toMatchObject({
      ownerUserId: null, owner: '', verificationMethod: '', implementationStatus: 'open',
    });
    const assigned = { ...archived, ownerUserId: 'owner', owner: 'Engineer', verificationMethod: 'Review the test report.' };
    expect(readSecurityRequirements([assigned])[0]).toMatchObject({
      ownerUserId: 'owner', owner: 'Engineer', verificationMethod: 'Review the test report.',
    });
  });

  it('distinguishes explicit implementation status changes from older drafts', () => {
    expect(parseRequirementDraft(draft)).not.toHaveProperty('implementationStatus');
    expect(parseRequirementDraft({ ...draft, implementationStatus: 'implemented' })).toMatchObject({ implementationStatus: 'implemented' });
    expect(parseRequirementDraft({ ...draft, implementationStatus: 'verified' })).toBeNull();
  });

  it('preserves stable numbers for archived entries and reads older versions with no register', () => {
    const catalogue = readSecurityRequirements([archived, { ...draft, number: 0 }]);
    expect(catalogue).toMatchObject([{ id: archived.id, number: 12, archived: true }]);
    expect(nextRequirementNumber(catalogue)).toBe(13);
    expect(requirementCode(catalogue[0].number)).toBe('SR-012');
    expect(readSecurityRequirements(undefined)).toEqual([]);
    expect(nextRequirementNumber([])).toBe(1);
  });

  it('shows archived links and flags links that do not belong to the supplied catalogue', () => {
    const node: DiagramNode = {
      id: 'component', type: 'software', position: { x: 0, y: 0 },
      data: { label: 'Gateway', measures: [{
        id: 'm1', title: 'Check MFA', status: 'mitigated', securityRequirementIds: [archived.id, 'external-id', archived.id],
      }] },
    };
    const result = aggregateDiagram([node], [], readSecurityRequirements([archived]));
    expect(result.traceabilityRows[0].requirements).toMatchObject([
      { id: archived.id, requirement: { number: 12, archived: true } },
      { id: 'external-id', requirement: undefined },
    ]);
  });
});
