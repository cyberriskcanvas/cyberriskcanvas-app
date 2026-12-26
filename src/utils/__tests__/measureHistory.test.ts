import { describe, expect, it } from 'vitest';
import { compareMeasurePlans, measurePlanSnapshot, readMeasurePlanHistory } from '../measureHistory';
import type { MeasurePlanning } from '../measurePlanning';

const original: MeasurePlanning = { owner: '', ownerUserId: null, dueDate: null, status: 'open' };

describe('measure planning history', () => {
  it('records only the fields that changed', () => {
    expect(compareMeasurePlans(original, { ...original })).toEqual([]);
    expect(compareMeasurePlans(original, { ...original, dueDate: '2027-01-19', status: 'in-progress' })).toEqual([
      { field: 'dueDate', previous: null, current: '2027-01-19' },
      { field: 'status', previous: 'open', current: 'in-progress' },
    ]);
  });

  it('distinguishes accounts with identical display names and shows the effective acceptance status', () => {
    const assigned = { ...original, owner: 'Alex', ownerUserId: 'original-account' };
    expect(compareMeasurePlans(assigned, { ...assigned, ownerUserId: 'different-account' })).toEqual([
      { field: 'owner', previous: 'Alex', current: 'Alex', accountChanged: true },
    ]);
    expect(measurePlanSnapshot({ ...assigned, riskAccepted: true, revision: 1 }).status).toBe('risk-accepted');
  });

  it('represents newly recorded removals as changes with known previous values', () => {
    expect(readMeasurePlanHistory({
      previousOwner: 'Supplier', owner: '', previousOwnerUserId: null, ownerUserId: null,
      previousDueDate: '2027-01-31', dueDate: null, previousStatus: 'open', status: 'open',
    })).toEqual({
      recordedValues: false,
      changes: [
        { field: 'owner', previous: 'Supplier', current: null, accountChanged: false },
        { field: 'dueDate', previous: '2027-01-31', current: null },
      ],
    });
  });

  it('records deputy account and coverage changes independently of the assignee', () => {
    const previousDeputy = { userId: 'first', name: 'Kim', startsOn: '2027-01-19', endsOn: '2027-01-20' };
    const deputy = { ...previousDeputy, userId: 'second', endsOn: '2027-01-23' };
    const record = { previousOwner: 'Alex', owner: 'Alex', previousStatus: 'open', status: 'open', previousDeputy, deputy };
    expect(readMeasurePlanHistory(record).changes).toEqual([
      { field: 'deputy', previous: previousDeputy, current: deputy, accountChanged: true },
    ]);
    expect(readMeasurePlanHistory({ ...record, deputy: null }).changes).toEqual([
      { field: 'deputy', previous: previousDeputy, current: null, accountChanged: false },
    ]);
  });

  it('shows legacy stored values without inferring prior values or unrecorded assignees', () => {
    const legacy = { dueDate: null, ownerUserId: null, status: 'mitigated' };
    expect(readMeasurePlanHistory(legacy)).toEqual({
      recordedValues: true,
      changes: [{ field: 'dueDate', current: null }, { field: 'status', current: 'mitigated' }],
    });
    expect(readMeasurePlanHistory({ ...legacy, ownerUserId: 'account' }, 'Alex').changes[0])
      .toEqual({ field: 'owner', current: 'Alex' });
  });
});
