import { describe, expect, it } from 'vitest';
import { isMeasureEscalated, measureDeadlineAttention, measureDeadlineWindow } from '../measureDeadlines';

const window = measureDeadlineWindow('2027-01-03');

describe('measure deadline follow-up', () => {
  it('distinguishes upcoming, due today and overdue measures at calendar boundaries', () => {
    expect(window).toEqual({ today: '2027-01-03', upcoming: '2027-01-10', escalationCutoff: '2026-12-27' });
    expect(measureDeadlineAttention({ status: 'open', dueDate: '2027-01-10' }, window)).toBe('dueSoon');
    expect(measureDeadlineAttention({ status: 'open', dueDate: '2027-01-11' }, window)).toBeNull();
    expect(measureDeadlineAttention({ status: 'in-progress', dueDate: '2027-01-03' }, window)).toBe('dueToday');
    expect(measureDeadlineAttention({ status: 'in-progress', dueDate: '2026-12-28' }, window)).toBe('overdue');
  });

  it('escalates on the seventh day overdue or when an unassigned measure reaches its deadline', () => {
    const late = measureDeadlineAttention({ status: 'open', dueDate: '2026-12-27' }, window);
    expect(late).toBe('longOverdue');
    expect(isMeasureEscalated(late)).toBe(true);
    const unassigned = measureDeadlineAttention({ status: 'open', dueDate: '2027-01-03' }, window, true);
    expect(unassigned).toBe('unassignedDue');
    expect(isMeasureEscalated(unassigned)).toBe(true);
    expect(measureDeadlineAttention({ status: 'open', dueDate: '2027-01-02' }, window, true)).toBe('unassignedOverdue');
    expect(measureDeadlineAttention({ status: 'open', dueDate: '2027-01-04' }, window, true)).toBe('dueSoon');
  });

  it('does not request implementation follow-up for accepted, implemented or undated measures', () => {
    expect(measureDeadlineAttention({ status: 'risk-accepted', dueDate: '2026-12-21' }, window, true)).toBeNull();
    expect(measureDeadlineAttention({ status: 'mitigated', dueDate: '2026-12-21' }, window)).toBeNull();
    expect(measureDeadlineAttention({ status: 'open', dueDate: null }, window, true)).toBeNull();
    expect(isMeasureEscalated('overdue')).toBe(false);
  });
});
