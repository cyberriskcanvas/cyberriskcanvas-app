import { describe, expect, it } from 'vitest';
import { readReleaseImpactPoint, releaseImpactSummaryContext, releaseImpactSummaryLimit } from '../releaseImpactAi';
import type { ReleaseImpactItem } from '@/utils/releaseImpact';

describe('release impact AI summary', () => {
  it('prioritizes open records and bounds how many details are sent', () => {
    const items: ReleaseImpactItem[] = Array.from({ length: 36 }, (_, i) => ({
      id: `internal-${i}`, kind: 'test', reason: 'changed', label: `Test ${i}`,
    }));
    const reviews = items.slice(0, 35).map(({ id }) => ({ itemId: id }));
    const context = releaseImpactSummaryContext(3, 2, items, reviews);
    expect(context.facts).toMatchObject({ release: 3, baseline: 2, total: 36, open: 1 });
    expect(context.facts.items).toHaveLength(releaseImpactSummaryLimit);
    expect(context.refs.P1).toBe('internal-35');
    expect(context.facts.items[0]).toMatchObject({ ref: 'P1', reviewed: false });
    expect(JSON.stringify(context.facts)).not.toContain('internal-35');
  });

  it('omits evidence names and excludes citations outside the checklist input', () => {
    const context = releaseImpactSummaryContext(3, 2, [
      { id: 'secret-file-id', kind: 'evidence', reason: 'changed', label: 'secret-file.pdf', location: 'Diagram' },
    ], []);
    expect(context.facts.items).toEqual([{ ref: 'P1', kind: 'evidence', reason: 'changed', reviewed: false }]);
    const point = { area: 'openWork', observation: 'An item is open.', nextStep: 'Check the file.', sources: ['P1'] };
    expect(readReleaseImpactPoint(point, new Set(['P1']))).toEqual(point);
    expect(readReleaseImpactPoint({ ...point, sources: ['P2'] }, new Set(['P1']))).toBeNull();
  });
});
