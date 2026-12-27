import { describe, expect, it } from 'vitest';
import { evidenceCandidateLimit, evidenceCandidates, readEvidenceSuggestion } from '../evidenceSuggestions';

describe('evidence suggestions', () => {
  it('prioritizes relevant names before applying the limit and excludes existing links', () => {
    const files = Array.from({ length: 40 }, (_, i) => ({ id: `file-${i}`, name: `Document ${i}.pdf` }));
    files.push({ id: 'existing', name: 'Audit Ereignisprotokoll.pdf' }, { id: 'match', name: 'Ereignisprotokoll Gerät.pdf' });
    const result = evidenceCandidates(files, new Set(['existing']), 'Gerät mit Ereignisprotokoll');
    expect(result.total).toBe(41);
    expect(result.candidates).toHaveLength(evidenceCandidateLimit);
    expect(result.candidates[0]).toMatchObject({ ref: 'E1', file: { id: 'match' } });
    expect(result.candidates.some(({ file }) => file.id === 'existing')).toBe(false);
  });

  it('rejects invented references and empty explanations', () => {
    const refs = new Set(['E1']);
    expect(readEvidenceSuggestion({ ref: 'E1', reason: ' Check the contents. ', fileId: 'invented' }, refs))
      .toEqual({ ref: 'E1', reason: 'Check the contents.' });
    expect(readEvidenceSuggestion({ ref: 'E2', reason: 'Not offered.' }, refs)).toBeNull();
    expect(readEvidenceSuggestion({ ref: 'E1', reason: '  ' }, refs)).toBeNull();
  });
});
