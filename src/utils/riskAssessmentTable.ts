import type { RiskLevel } from '@/types';

type Facet = readonly [id: string, label: string];

export const assessmentTableViews = ['risks', 'threats', 'measures', 'assets'] as const;
export type AssessmentTableView = (typeof assessmentTableViews)[number];
export const assessmentSorts = ['default', 'risk-low', 'component', 'name'] as const;
export const riskAssessmentGroupings = ['none', 'component', 'level', 'status', 'owner'] as const;
type RiskAssessmentGrouping = (typeof riskAssessmentGroupings)[number];

export type AssessmentRow = {
  id: string;
  componentId: string;
  componentLabel: string;
  cells: string[];
  status?: Facet;
  owner?: Facet;
  level?: RiskLevel;
  score?: number;
  reviewDue?: boolean;
};

export type AssessmentFilters = {
  component: string;
  status: string;
  owner: string;
  level: string;
  reviewDue: boolean;
  sort: (typeof assessmentSorts)[number];
  groupBy: RiskAssessmentGrouping;
};

export const defaultAssessmentFilters: AssessmentFilters = {
  component: '', status: '', owner: '', level: '', reviewDue: false, sort: 'default', groupBy: 'none',
};

export function assessmentRowKey({ componentId, id }: Pick<AssessmentRow, 'componentId' | 'id'>) {
  return JSON.stringify([componentId, id]);
}

export function riskAssessmentRows(
  rows: readonly AssessmentRow[], filters: AssessmentFilters, query: string, editing: string | null, locale: string,
) {
  const { component, status, owner, level, reviewDue, sort } = filters;
  const visible = rows.filter((row) =>
    assessmentRowKey(row) === editing || (
      (!component || row.componentId === component) &&
      (!status || row.status?.[0] === status) &&
      (!owner || row.owner?.[0] === owner) &&
      (!level || row.level === level) &&
      (!reviewDue || row.reviewDue) &&
      (!query || [row.componentLabel, ...row.cells].some((value) => value.toLocaleLowerCase().includes(query)))
    ),
  );
  if (sort === 'risk-low') return visible.sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  if (sort === 'default') return visible;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  if (sort === 'component') return visible.sort((a, b) => collator.compare(a.componentLabel, b.componentLabel));
  return visible.sort((a, b) => collator.compare(a.cells[0], b.cells[0]));
}

export function groupRiskAssessmentRows(
  rows: AssessmentRow[], groupBy: RiskAssessmentGrouping, levels: Record<RiskLevel, string>, missing: string,
) {
  if (groupBy === 'none') return [{ label: null, rows }];

  const facets: Record<Exclude<RiskAssessmentGrouping, 'none'>, (row: AssessmentRow) => Facet | undefined> = {
    component: ({ componentId, componentLabel }) => [componentId, componentLabel],
    level: ({ level }) => level ? [level, levels[level]] : undefined,
    status: ({ status }) => status,
    owner: ({ owner }) => owner,
  };
  const groups = new Map<string | null, { label: string; rows: AssessmentRow[] }>();
  for (const row of rows) {
    const [key, label] = facets[groupBy](row) ?? [null, missing];
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { label, rows: [row] });
  }
  return [...groups.values()];
}
