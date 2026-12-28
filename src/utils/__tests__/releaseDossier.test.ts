import { describe, expect, it } from 'vitest';
import { dossierCoverage } from '../releaseDossier';

describe('Annex VII coverage in a release dossier', () => {
  it('distinguishes included originals, notes and missing release material', () => {
    const rows = dossierCoverage({ '2a': 'partial', '8': 'missing' }, { '4': 'Support rationale', '8': 'Inventory elsewhere' },
      new Map([['6', 'evidence/001-test-report.pdf']]));
    expect(rows.find(({ point }) => point === '6')).toMatchObject({ state: 'available', attachment: 'evidence/001-test-report.pdf' });
    expect(rows.find(({ point }) => point === '4')).toMatchObject({ state: 'partial', note: 'Support rationale' });
    expect(rows.find(({ point }) => point === '8')?.state).toBe('partial');
    expect(rows.find(({ point }) => point === '1(d)')?.state).toBe('missing');
    expect(rows.find(({ point }) => point === '2(a)')?.state).toBe('partial');
  });
});
