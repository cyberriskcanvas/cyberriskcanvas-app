'use client';

import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import type { MeasurePlanning } from '@/utils/measurePlanning';

export function MeasureAssignee({ plan, dateFormat }: { plan: MeasurePlanning; dateFormat: Intl.DateTimeFormat }) {
  const { t } = useMeasurePlanningT();
  return (
    <div className="min-w-0 break-words">
      <span>{plan.owner || t.unassigned}</span>
      {plan.deputy && <p className="mt-0.5 text-xs text-[#6b6460]">
        {t.deputy} · {plan.deputy.name}
        <span className="block">{dateFormat.formatRange(new Date(plan.deputy.startsOn), new Date(plan.deputy.endsOn))}</span>
      </p>}
    </div>
  );
}
