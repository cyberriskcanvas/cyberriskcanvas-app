import { describe, expect, it } from 'vitest';
import { measureEvidenceDownloadHref, measureEvidenceFiles } from '../measureEvidence';

const measure = { id: 'm1', evidenceFiles: [
  { id: 'retained', name: 'Frozen report.pdf' },
  { id: 'missing', name: 'Old report.pdf' },
  { id: 'retained', name: 'Duplicate report.pdf' },
] };
const records = new Map([['retained', {
  id: 'retained', name: 'Stored report.pdf', size: 2048, diagramId: 'diagram', measureId: 'm1', removedAt: new Date('2026-12-01'),
}]]);

describe('measure evidence', () => {
  it('keeps retained files and missing references in archived releases', () => {
    expect(measureEvidenceFiles(measure, 'diagram', records, true)).toEqual([
      { id: 'retained', name: 'Frozen report.pdf', available: true, size: 2048 },
      { id: 'missing', name: 'Old report.pdf', available: false, size: null },
    ]);
  });

  it('hides detached files from the working version and scopes references to their measure', () => {
    expect(measureEvidenceFiles(measure, 'diagram', records, false)).toEqual([
      { id: 'missing', name: 'Old report.pdf', available: false, size: null },
    ]);
    expect(measureEvidenceFiles(measure, 'another-diagram', records, true)[0]).toMatchObject({ available: false });
  });

  it('makes a release download explicitly version-specific', () => {
    expect(measureEvidenceDownloadHref('product', 'file', 'release 1'))
      .toBe('/api/projects/product/evidence/file?download=1&version=release+1');
  });
});
