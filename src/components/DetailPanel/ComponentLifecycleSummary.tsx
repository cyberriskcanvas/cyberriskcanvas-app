import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useLanguageStore } from '@/store/languageStore';
import type { ComponentLifecycle } from '@/types';
import { lifecycleMilestones } from '@/utils/componentLifecycle';

export function ComponentLifecycleSummary({ lifecycle }: { lifecycle: ComponentLifecycle }) {
  const t = useComponentLibraryT();
  const lang = useLanguageStore((state) => state.lang);
  const format = new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const status = lifecycleMilestones(lifecycle);
  const dates = [
    { field: 'supportEnd', expired: status.supportEnded, label: t.lifecycle.supportEnded },
    { field: 'endOfLife', expired: status.endOfLifeReached, label: t.lifecycle.endOfLifeReached },
  ] as const;
  return (
    <dl className="space-y-1 break-words text-xs">
      {lifecycle.manufacturer && <div className="flex flex-wrap gap-x-2">
        <dt className="font-medium">{t.fields.manufacturer}</dt><dd className="min-w-0">{lifecycle.manufacturer}</dd>
      </div>}
      {dates.map(({ field, expired, label }) => {
        const date = lifecycle[field];
        if (!date) return null;
        return <div key={field} className="flex flex-wrap gap-x-2">
          <dt className="font-medium">{t.fields[field]}</dt>
          <dd><time dateTime={date}>{format.format(new Date(date))}</time>{expired && <span className="ml-1 font-medium text-amber-900"> · {label}</span>}</dd>
        </div>;
      })}
      {lifecycle.lifecycleSource && <div>
        <dt className="sr-only">{t.fields.lifecycleSource}</dt>
        <dd><a href={lifecycle.lifecycleSource} target="_blank" rel="noreferrer" className="text-indigo-800 underline">{t.lifecycle.sourceLink}</a></dd>
      </div>}
    </dl>
  );
}
