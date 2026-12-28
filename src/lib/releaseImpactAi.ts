import { promptText, readCitedReviewPoint } from './aiSuggestions';
import type { ReleaseImpactDecision, ReleaseImpactItem } from '@/utils/releaseImpact';

export const releaseImpactSummaryLimit = 30;
const areas = ['changes', 'openWork'] as const;

export function releaseImpactSummaryContext(
  number: number, baseline: number | null, items: ReleaseImpactItem[], reviews: Pick<ReleaseImpactDecision, 'itemId'>[],
) {
  const reviewed = new Set(reviews.map(({ itemId }) => itemId));
  const ordered = [...items].sort((a, b) => Number(reviewed.has(a.id)) - Number(reviewed.has(b.id)) || a.id.localeCompare(b.id));
  const candidates = ordered.slice(0, releaseImpactSummaryLimit);
  const title = (value: string | undefined) => promptText(value?.replace(/https?:\/\/[^\s]+/gi, ''), 180);
  return {
    identifiers: ordered.map(({ id }) => [id, reviewed.has(id)] as const),
    refs: Object.fromEntries(candidates.map(({ id }, index) => [`P${index + 1}`, id])),
    facts: {
      release: number, baseline, total: items.length, open: items.filter(({ id }) => !reviewed.has(id)).length,
      items: candidates.map((item, index) => ({
        ref: `P${index + 1}`, kind: item.kind, reason: item.reason, reviewed: reviewed.has(item.id),
        ...(item.kind !== 'evidence' && { title: title(item.label), location: title(item.location) }),
      })),
    },
  };
}

export function readReleaseImpactPoint(raw: unknown, refs: ReadonlySet<string>) {
  return readCitedReviewPoint(raw, areas, refs);
}
