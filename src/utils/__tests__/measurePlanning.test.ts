import { describe, expect, it } from 'vitest';
import type { Measure } from '@/types';
import {
  addCalendarDays, applyMeasurePlanning, matchingWorkFilters, measureCanvasHref, measurePlanningRevision, measurePlanStatus,
  measureTargetKey, measureWorklistHref, parseMeasurePlanning, preserveMeasurePlanning, readMeasurePlanning,
  readMeasureTarget, type MeasureWorkItem,
} from '../measurePlanning';

const simple: Measure = { id: 'm', title: 'Verify gateway access', status: 'open' };
const workItem = (overrides: Partial<Measure> = {}): MeasureWorkItem => ({
  diagramId: 'diagram', diagramName: 'Architecture', componentId: 'node', componentLabel: 'Gateway', measureId: simple.id,
  title: simple.title, plan: readMeasurePlanning({ ...simple, ...overrides }),
  verification: 'unlinked', verificationTests: [],
});

describe('measure planning', () => {
  it('displays older accepted measures in the accepted status even with an open stored status', () => {
    expect(measurePlanStatus(workItem({ status: 'open', riskAccepted: true }).plan)).toBe('risk-accepted');
    expect(measurePlanStatus(workItem({ status: 'risk-accepted' }).plan)).toBe('risk-accepted');
    expect(measurePlanStatus(workItem({ status: 'mitigated' }).plan)).toBe('mitigated');
  });
  it('accepts calendar dates and rejects impossible dates', () => {
    const base = { owner: '', ownerUserId: null, status: 'open' };
    expect(parseMeasurePlanning({ ...base, dueDate: '2028-02-29' })).toMatchObject({ dueDate: '2028-02-29' });
    expect(parseMeasurePlanning({ ...base, dueDate: '2026-02-29' })).toBeNull();
    expect(parseMeasurePlanning({ ...base, dueDate: '2026-03-01T10:00:00Z' })).toBeNull();
    expect(addCalendarDays('2026-12-29', 7)).toBe('2027-01-05');
  });

  it('keeps overdue and upcoming filters separate and excludes closed measures', () => {
    const check = (item: MeasureWorkItem) => matchingWorkFilters(item, 'me', '2026-10-10', '2026-10-17');
    expect(check(workItem({ dueDate: '2026-10-09' }))).toEqual(['all', 'unassigned', 'overdue']);
    expect(check(workItem({ dueDate: '2026-10-10' }))).toContain('dueSoon');
    expect(check(workItem({ dueDate: '2026-10-17' }))).toContain('dueSoon');
    expect(check(workItem({ dueDate: '2026-10-18' }))).not.toContain('dueSoon');
    expect(check(workItem({ dueDate: '2026-10-09', status: 'mitigated' }))).toEqual(['all', 'verification']);
    expect(check(workItem({ dueDate: '2026-10-09', status: 'risk-accepted' }))).toEqual(['all']);
  });

  it('uses the account ID for personal tasks and keeps legacy free-text owners', () => {
    const filters = (item: MeasureWorkItem) => matchingWorkFilters(item, 'me', '2026-10-10', '2026-10-17');
    expect(filters(workItem({ owner: 'Alex' }))).toEqual(['all']);
    expect(filters(workItem({ owner: 'Alex', ownerUserId: 'different-person' }))).not.toContain('mine');
    expect(filters(workItem({ owner: 'Alex', ownerUserId: 'me' }))).toContain('mine');
    expect(filters({ ...workItem({ ownerUserId: 'me', status: 'mitigated' }), verification: 'verified' })).not.toContain('mine');
  });

  it('accepts a calendar window for a distinct deputy of an account-based assignee', () => {
    const planning = { owner: 'Alex', ownerUserId: 'owner', dueDate: null, status: 'open' };
    const deputy = { userId: 'cover', name: 'Kim', startsOn: '2028-02-29', endsOn: '2028-02-29' };
    expect(parseMeasurePlanning({ ...planning, deputy })).toMatchObject({ deputy });
    expect(parseMeasurePlanning({ ...planning, deputy: { ...deputy, userId: 'owner' } })).toBeNull();
    expect(parseMeasurePlanning({ ...planning, deputy: { ...deputy, endsOn: '2028-02-28' } })).toBeNull();
    expect(parseMeasurePlanning({ ...planning, deputy: { ...deputy, startsOn: '2028-02-30' } })).toBeNull();
    expect(parseMeasurePlanning({ ...planning, ownerUserId: null, deputy })).toBeNull();
    expect(parseMeasurePlanning(planning)).not.toHaveProperty('deputy');
  });

  it('preserves a newer deputy through a stale canvas save and clears coverage on reassignment', () => {
    const original: Measure = { ...simple, owner: 'Alex', ownerUserId: 'owner' };
    const initial = readMeasurePlanning(original);
    const deputy = { userId: 'cover', name: 'Kim', startsOn: '2028-02-29', endsOn: '2028-03-01' };
    const saved = applyMeasurePlanning(original, { ...initial, deputy });
    expect(preserveMeasurePlanning({ ...original, description: 'Canvas edit' }, saved)).toMatchObject({
      description: 'Canvas edit', deputy, planningRevision: 1,
    });
    expect(applyMeasurePlanning(saved, { ...initial, status: 'in-progress' }).deputy).toEqual(deputy);
    expect(applyMeasurePlanning(saved, { ...initial, ownerUserId: 'another-owner' }).deputy).toBeUndefined();
  });

  it('preserves new planning on stale canvas autosaves without dropping measure content', () => {
    const saved = applyMeasurePlanning(simple, { owner: 'Alex', ownerUserId: 'team-member', dueDate: '2026-10-10', status: 'in-progress' });
    expect(measurePlanningRevision(readMeasurePlanning(saved))).not.toBe(measurePlanningRevision(readMeasurePlanning(simple)));
    expect(preserveMeasurePlanning({ ...simple, description: 'Updated on canvas' }, saved)).toMatchObject({
      description: 'Updated on canvas', owner: 'Alex', ownerUserId: 'team-member',
      status: 'in-progress', dueDate: '2026-10-10', planningRevision: 1,
    });
    expect(preserveMeasurePlanning({ ...simple, riskAccepted: true, status: 'risk-accepted' }, saved).status).toBe('risk-accepted');
    expect(preserveMeasurePlanning({ ...saved, status: 'mitigated' }, saved).status).toBe('mitigated');
  });

  it('links the exact measure in its diagram and component in both directions', () => {
    const target = { diagramId: 'diagram/a', componentId: 'component & ä', measureId: 'measure/#1' };
    const canvas = new URL(measureCanvasHref(target), 'https://example.test');
    const worklist = new URL(measureWorklistHref(target, { filter: 'mine' }), 'https://example.test');
    expect(canvas.pathname).toBe('/diagram/diagram%2Fa');
    expect(canvas.searchParams.get('view')).toBe('measures');
    expect(worklist.pathname).toBe('/diagram/diagram%2Fa/dashboard');
    expect(worklist.searchParams.get('tab')).toBe('measures');
    expect(worklist.searchParams.get('filter')).toBe('mine');
    for (const { searchParams } of [canvas, worklist]) {
      expect(readMeasureTarget(target.diagramId, searchParams.get('component'), searchParams.get('measure'))).toEqual(target);
    }
    expect(measureTargetKey(target)).not.toBe(measureTargetKey({ ...target, diagramId: 'diagram/b' }));
    expect(readMeasureTarget('diagram', 'component', ['duplicate', 'query'])).toBeNull();
    expect(readMeasureTarget('diagram', 'component', '')).toBeNull();
  });

  it('opens a measure from another diagram in the selected version of the current dashboard', () => {
    const target = { diagramId: 'old/archived', componentId: 'gateway + test', measureId: 'review #1' };
    const url = new URL(measureWorklistHref(target, {
      dashboardDiagramId: 'current/diagram', versionId: 'release + 2',
    }), 'https://example.test');
    expect(url.pathname).toBe('/diagram/current%2Fdiagram/dashboard');
    expect(url.searchParams.get('version')).toBe('release + 2');
    expect(readMeasureTarget(url.searchParams.get('measureDiagram'), url.searchParams.get('component'), url.searchParams.get('measure')))
      .toEqual(target);
    expect(readMeasureTarget('', target.componentId, target.measureId)).toBeNull();
  });
});
