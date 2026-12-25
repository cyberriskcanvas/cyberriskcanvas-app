import { describe, expect, it } from 'vitest';
import { verificationEnglish } from '@/i18n/verification';
import { versionComparisonEnglish } from '@/i18n/versionComparison';
import type { VersionChange } from '../projectVersionDiff';
import {
  filterVersionChanges, readVersionComparisonFilters, versionComparisonFilterFragment, type VersionComparisonFilters,
} from '../versionComparisonPresentation';

const changes: VersionChange[] = [{
  id: 'm', category: 'measures', kind: 'modified', label: 'Prüfung der Anmeldung', location: 'Gateway West',
  fields: [
    { name: 'owner', before: 'Alex', after: 'Nina' },
    { name: 'verification', before: 'pending', after: 'verified' },
  ],
}, {
  id: 't', category: 'tests', kind: 'modified', label: 'Status prüfen', location: 'Gateway East',
  fields: [{ name: 'status', before: 'untested', after: 'passed' }],
}];

function search(query: string, category: VersionComparisonFilters['category'] = '') {
  return filterVersionChanges(changes, { category, kind: 'modified', query }, versionComparisonEnglish, verificationEnglish)
    .map(({ id }) => id);
}

describe('version comparison search', () => {
  it('combines case- and accent-insensitive terms across names, locations and field values', () => {
    expect(search(' PRUFUNG   west ALEX nina ')).toEqual(['m']);
    expect(search('gateway   ')).toEqual(['m', 't']);
    expect(search('gateway elsewhere')).toEqual([]);
    expect(search('gateway', 'tests')).toEqual(['t']);
  });

  it('finds displayed verification labels and raw values', () => {
    expect(search('pending verification')).toEqual(['m']);
    expect(search('testergebnis')).toEqual([]);
    expect(search('test result passed')).toEqual(['t']);
  });

  it('round-trips Unicode and punctuation in the shared fragment and ignores unknown filters', () => {
    const original: VersionComparisonFilters = { category: 'measures', kind: 'removed', query: 'Prüfung & + #2' };
    const fragment = versionComparisonFilterFragment(original);
    expect(fragment).not.toContain(' #');
    expect(readVersionComparisonFilters(`#${fragment}`)).toEqual(original);
    expect(readVersionComparisonFilters('#category=elsewhere&kind=invalid&q=search')).toEqual({
      category: '', kind: '', query: 'search',
    });
    expect(versionComparisonFilterFragment({ category: '', kind: '', query: '' })).toBe('');
  });
});
