import { describe, expect, it } from 'vitest';
import { parseLocalAdvisories } from '../localAdvisories';

describe('parseLocalAdvisories', () => {
  it('distinguishes known matches, explicitly clear versions and uncovered versions', () => {
    const record = { id: 'TEST-1', summary: 'Example', aliases: ['CVE-2027-0001'] };
    const catalogue = parseLocalAdvisories({ version: 1, packages: { 'pkg:npm/example@1': [record], 'pkg:npm/example@2': [] } });
    expect(catalogue?.get('pkg:npm/example@1')).toEqual([record]);
    expect(catalogue?.get('pkg:npm/example@2')).toEqual([]);
    expect(catalogue?.get('pkg:npm/example@3')).toBeUndefined();
  });

  it('rejects invalid keys and malformed advisory data instead of treating them as empty results', () => {
    expect(parseLocalAdvisories({ version: 1, packages: { 'pkg:npm/example': [] } })).toBeNull();
    expect(parseLocalAdvisories({ version: 1, packages: { 'pkg:npm/example@1': [{ id: 'TEST-1', affected: [null] }] } })).toBeNull();
    expect(parseLocalAdvisories({ version: 2, packages: {} })).toBeNull();
  });
});
