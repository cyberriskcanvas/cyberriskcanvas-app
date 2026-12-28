import { describe, expect, it } from 'vitest';
import type { NodeData } from '@/types';
import { captureLibraryComponent, newNodeFromLibrary } from '../componentLibrary';
import { applyLibraryRequirements, captureLibraryRequirements, readLibraryRequirements } from '../componentLibraryRequirements';
import { readSecurityRequirements, type ProductSecurityRequirement } from '../productSecurityRequirements';

const source = { diagramId: 'diagram-source', componentId: 'component-source' };
const pin = { entryId: 'controller', version: 3, name: 'Controller' };
const sourceTest = { id: 'template-test', title: 'Verify access', targetComponent: 'Controller', precondition: '', testSteps: ['Try invalid credentials'],
  expectedResult: 'Access denied', source: 'manual' as const, status: 'passed' as const };
const requirement: ProductSecurityRequirement = { id: 'origin-requirement', title: 'Require authentication', rationale: 'Restrict access to configuration',
  acceptanceCriteria: 'Unauthenticated changes are rejected', references: 'Policy 4', verificationMethod: 'Review access test',
  archived: false, number: 12, revision: 3, owner: 'Original assignee', ownerUserId: 'assignee', implementationStatus: 'implemented',
  evidenceIds: ['origin-file'], testLinks: [{ ...source, testId: 'template-test' }, { ...source, componentId: 'other', testId: 'other-test' }] };
const template = { id: requirement.id, title: requirement.title, rationale: requirement.rationale, acceptanceCriteria: requirement.acceptanceCriteria,
  verificationMethod: requirement.verificationMethod, references: requirement.references, testIds: ['template-test'] };

const node: NodeData = { label: 'Controller', componentType: 'plc', securityTests: [sourceTest],
  measures: [{ id: 'measure', title: 'Restrict access', status: 'mitigated', securityRequirementIds: ['measure-requirement', 'archived-requirement'] }] };

describe('component library requirements', () => {
  it('captures only active requirements on the source component and strips product decisions', () => {
    const catalogue = [requirement, { ...requirement, id: 'measure-requirement', testLinks: [] },
      { ...requirement, id: 'archived-requirement', archived: true }, { ...requirement, id: 'unrelated', testLinks: [] }];
    const captured = captureLibraryRequirements(node, source, catalogue, new Set(['measure']), new Set(['template-test']));
    expect(captured).toEqual([template, { ...template, id: 'measure-requirement', testIds: [] }]);
    expect(readLibraryRequirements(captured)).toEqual(captured);
    expect(readLibraryRequirements([{ ...template, acceptanceCriteria: '' }, null])).toEqual([]);
  });

  it('creates fresh copied test IDs before building product requirement links', () => {
    const captured = captureLibraryComponent('hardware', node);
    if (!captured) throw new Error('Invalid library capture');
    let id = 0;
    const copy = newNodeFromLibrary({ ...pin, snapshot: { ...captured, requirements: [template] } }, { x: 0, y: 0 }, () => `copy-${++id}`);
    const copiedTest = copy.data.securityTests?.[0];
    expect(copiedTest?.status).toBe('untested');
    expect(copiedTest?.id).not.toBe('template-test');
    expect(copy.data.componentLibrary?.requirementTests).toEqual({ 'template-test': copiedTest?.id });
    expect(readLibraryRequirements(undefined)).toEqual([]);
  });

  it('reuses one open register entry per library version while adding tests for each copy once', () => {
    const sourceLocal = { ...requirement, title: 'Separate local requirement' };
    const first = { diagramId: 'target-diagram', componentId: 'first-copy' };
    const second = { diagramId: 'target-diagram', componentId: 'second-copy' };
    const attach = (current: ProductSecurityRequirement[], target: typeof first, testId: string) => {
      const result = applyLibraryRequirements(current, [template], pin, target, new Map([['template-test', testId]]), new Set([testId]), () => 'new-id');
      if (!result) throw new Error('Expected available test capacity');
      return result;
    };
    const initial = attach([sourceLocal], first, 'first-test');
    expect(initial.attached).toBe(1);
    expect(initial.requirements[1]).toMatchObject({ id: 'new-id', number: 13, ownerUserId: null, implementationStatus: 'open',
      testLinks: [{ ...first, testId: 'first-test' }] });
    expect(initial.requirements[1]).not.toHaveProperty('evidenceIds');
    const edited = { ...initial.requirements[1], title: 'Local wording', revision: 2, testLinks: [] };
    const retry = attach([sourceLocal, edited], first, 'first-test');
    expect(retry).toMatchObject({ attached: 0, requirements: [sourceLocal, edited] });
    const next = attach(retry.requirements, second, 'second-test');
    expect(next.requirements).toHaveLength(2);
    expect(next.requirements[1]).toMatchObject({ title: 'Local wording', revision: 3,
      testLinks: [{ ...second, testId: 'second-test' }], librarySource: { version: 3, components: [first, second] } });
    expect(readSecurityRequirements(next.requirements)).toEqual(next.requirements);
    const archived = { ...next.requirements[1], archived: true };
    expect(attach([sourceLocal, archived], { ...second, componentId: 'third-copy' }, 'third-test').attached).toBe(0);
  });

  it('creates no dangling verification link when a copied test has been removed', () => {
    const result = applyLibraryRequirements([], [template], pin, source, new Map([['template-test', 'deleted']]), new Set(), () => 'new-id');
    expect(result?.requirements[0].testLinks).toEqual([]);
  });
});
