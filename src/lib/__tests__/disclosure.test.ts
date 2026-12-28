import { describe, expect, it } from 'vitest';
import { sanitizeDisclosure, sanitizeDisclosureEvent } from '../disclosure';

describe('PSIRT inputs', () => {
  const now = new Date('2027-01-02T12:00:00Z');
  const intake = { title: '  Product report ', summary: '  Intake summary ', reporter: '', affectedVersions: '1.2–1.4',
    receivedAt: '2027-01-01T10:00:00Z', ownerId: '', dueAt: '' };

  it('accepts an unassigned intake with optional contact and follow-up', () => {
    expect(sanitizeDisclosure(intake, now)).toEqual({ ...intake, title: 'Product report', summary: 'Intake summary',
      receivedAt: new Date(intake.receivedAt), ownerId: null, dueAt: null });
    expect(sanitizeDisclosure({ ...intake, dueAt: '2027-01-10T12:00:00Z', ownerId: 'owner' }, now)?.dueAt)
      .toEqual(new Date('2027-01-10T12:00:00Z'));
  });

  it('rejects future intake, invalid due dates and missing or oversized required text', () => {
    expect(sanitizeDisclosure({ ...intake, receivedAt: '2027-01-03T00:00:00Z' }, now)).toBeNull();
    expect(sanitizeDisclosure({ ...intake, dueAt: 'tomorrow' }, now)).toBeNull();
    expect(sanitizeDisclosure({ ...intake, summary: ' ' }, now)).toBeNull();
    expect(sanitizeDisclosure({ ...intake, title: 'x'.repeat(201) }, now)).toBeNull();
  });

  it('requires a record of each decision and preserves lessons only in closing reports', () => {
    expect(sanitizeDisclosureEvent({ kind: 'close', note: 'Resolved', lessons: ' Improve intake ' }))
      .toEqual({ kind: 'close', note: 'Resolved', lessons: 'Improve intake' });
    expect(sanitizeDisclosureEvent({ kind: 'reopen', note: 'New evidence', lessons: 'Ignored' }))
      .toEqual({ kind: 'reopen', note: 'New evidence', lessons: null });
    expect(sanitizeDisclosureEvent({ kind: 'reportable', note: ' ' })).toBeNull();
    expect(sanitizeDisclosureEvent({ kind: 'intake', note: 'Forged intake' })).toBeNull();
  });
});
