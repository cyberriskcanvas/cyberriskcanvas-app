import { describe, expect, it } from 'vitest';
import type { Risk } from '@/types';
import { isRiskReviewDue, parseRiskPlanning, riskAcceptanceState } from '../riskPlanning';

const risk: Risk = {
  id: 'risk', threatId: 'threat', status: 'open', likelihood: 2, impact: 4, level: 'medium',
};

describe('risk planning dates', () => {
  it('accepts calendar days and rejects impossible dates', () => {
    const plan = { ownerUserId: null, acceptanceExpiresOn: '2028-02-29', reviewDueOn: null };
    expect(parseRiskPlanning(plan)).toEqual(plan);
    expect(parseRiskPlanning({ ...plan, acceptanceExpiresOn: '2026-02-29' })).toBeNull();
    expect(parseRiskPlanning({ ...plan, reviewDueOn: '2026-07-26T00:00:00Z' })).toBeNull();
  });

  it('expires the day after the acceptance deadline and adds the risk to due reviews', () => {
    const accepted = { ...risk, acceptedBy: 'Engineer', acceptanceExpiresOn: '2026-07-26' };
    expect(riskAcceptanceState(accepted, '2026-07-26')).toBe('accepted');
    expect(isRiskReviewDue(accepted, '2026-07-26')).toBe(false);
    expect(riskAcceptanceState(accepted, '2026-07-27')).toBe('expired');
    expect(isRiskReviewDue({ ...accepted, reviewDueOn: '2026-08-03' }, '2026-07-27')).toBe(true);
  });

  it('supports independent reviews and accepts prior undated decisions', () => {
    const legacy = { ...risk, acceptedByProfile: true, reviewDueOn: '2026-07-26' };
    expect(riskAcceptanceState(legacy, '2026-07-26')).toBe('accepted');
    expect(isRiskReviewDue(legacy, '2026-07-25')).toBe(false);
    expect(isRiskReviewDue(legacy, '2026-07-26')).toBe(true);
    expect(isRiskReviewDue({ ...risk, reviewDueOn: '2026-07-26' }, '2026-07-26')).toBe(true);
    expect(riskAcceptanceState({ ...risk, acceptanceExpiresOn: '2026-07-22' }, '2026-07-26')).toBe('none');
  });
});
