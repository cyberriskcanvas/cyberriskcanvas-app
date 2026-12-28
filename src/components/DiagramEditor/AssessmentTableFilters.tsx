'use client';

import type { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { riskAssessmentGroupings, type AssessmentFilters, type AssessmentRow, type AssessmentTableView } from '@/utils/riskAssessmentTable';

type Option = readonly [value: string, label: string];
const selectClass = 'min-w-0 max-w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm';

function FilterSelect({ label, all, value, options, unavailable, onChange }: {
  label: string; all?: string; value: string; options: readonly Option[]; unavailable: string; onChange: (value: string) => void;
}) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className={selectClass}>
      {all && <option value="">{all}</option>}
      {value && !options.some(([id]) => id === value) && <option value={value}>{unavailable}</option>}
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  );
}

export function AssessmentTableFilters({ rows, view, t, filters, locale, onChange }: {
  rows: readonly AssessmentRow[];
  view: AssessmentTableView;
  t: ReturnType<typeof useRiskAssessmentT>;
  filters: AssessmentFilters;
  locale: string;
  onChange: (filters: AssessmentFilters) => void;
}) {
  const { filters: labels } = t;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const sorted = (entries: Option[]) => [...new Map(entries)].sort((a, b) => collator.compare(a[1], b[1]));
  const components = sorted(rows.map((row) => [row.componentId, row.componentLabel]));
  const statuses = sorted(rows.flatMap((row) => row.status ? [row.status] : []));
  const owners = sorted(rows.flatMap((row) => row.owner ? [row.owner] : []));
  const sorts: readonly (readonly [AssessmentFilters['sort'], string])[] = [
    ['default', view === 'risks' ? labels.riskHigh : labels.defaultSort],
    ...(view === 'risks' ? [['risk-low', labels.riskLow] as const] : []),
    ['component', labels.byComponent],
    ['name', labels.byName],
  ];

  const riskOptions = view === 'risks';
  const advancedCount = Number((view === 'measures' || riskOptions) && Boolean(filters.owner))
    + Number(filters.sort !== 'default')
    + Number(riskOptions && filters.groupBy !== 'none')
    + Number(riskOptions && filters.reviewDue);

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <FilterSelect label={t.columns.component} all={labels.allComponents} value={filters.component} options={components}
          unavailable={labels.unavailable}
          onChange={(component) => onChange({ ...filters, component })} />
        {view === 'risks' && <FilterSelect label={t.columns.rating} all={labels.allLevels} value={filters.level} options={Object.entries(t.levels)}
          unavailable={labels.unavailable}
          onChange={(level) => onChange({ ...filters, level })} />}
        {view !== 'assets' && <FilterSelect label={t.columns.status} all={labels.allStatuses} value={filters.status} options={statuses}
          unavailable={labels.unavailable}
          onChange={(status) => onChange({ ...filters, status })} />}
      </div>
      <details className="min-w-0 rounded-md border border-[#ded9cf] bg-white open:basis-full">
        <summary className="cursor-pointer rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-[#eeeae4]">
          {advancedCount > 0 ? labels.moreActive(advancedCount) : labels.more}
        </summary>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#ded9cf] p-2">
          {(view === 'measures' || view === 'risks') && <FilterSelect label={t.columns.owner} all={labels.allOwners} value={filters.owner} options={owners}
            unavailable={labels.unavailable}
            onChange={(owner) => onChange({ ...filters, owner })} />}
          <FilterSelect label={labels.sort} value={filters.sort} options={sorts}
            unavailable={labels.unavailable}
            onChange={(selected) => onChange({ ...filters, sort: sorts.find(([id]) => id === selected)?.[0] ?? 'default' })} />
          {view === 'risks' && <FilterSelect label={labels.groupBy} value={filters.groupBy}
            options={riskAssessmentGroupings.map((value) => [value, labels.groupings[value]])}
            unavailable={labels.unavailable}
            onChange={(selected) => onChange({ ...filters, groupBy: riskAssessmentGroupings.find((value) => value === selected) ?? 'none' })} />}
          {view === 'risks' && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={filters.reviewDue} onChange={(event) => onChange({ ...filters, reviewDue: event.target.checked })} />
            {labels.dueReviews}
          </label>}
        </div>
      </details>
    </>
  );
}
