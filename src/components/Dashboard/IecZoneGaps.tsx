'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useIecZoneGapsT } from '@/i18n/iecZoneGaps';
import { useVerificationT } from '@/i18n/verification';
import type { CiLatest } from '@/lib/ciTestStatus';
import type { DiagramNode } from '@/types';
import { collectIecZoneGaps } from '@/utils/iecZoneGaps';

export function IecZoneGaps({ diagramId, nodes, ciLatest }: { diagramId: string; nodes: DiagramNode[]; ciLatest: CiLatest[] }) {
  const t = useIecZoneGapsT();
  const vt = useVerificationT();
  const heading = useId();
  const [selected, setSelected] = useState<string>();
  const zones = useMemo(() => collectIecZoneGaps(nodes, ciLatest), [nodes, ciLatest]);
  const value = (id: string | null) => JSON.stringify(id);
  const zone = zones.find(({ id }) => value(id) === selected) ?? zones[0];
  const componentHref = (id: string) => `/diagram/${encodeURIComponent(diagramId)}?${new URLSearchParams({ component: id, view: 'iec62443' })}`;

  return (
    <section aria-labelledby={heading} className="space-y-3 rounded-xl border border-[#e5e1d8] bg-white p-4 sm:p-5">
      <h3 id={heading} className="text-sm font-semibold text-[#1a1917]">{t.title}</h3>
      <p className="text-xs text-[#6b6460]">{t.scope}</p>
      {zone ? <>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <label className="min-w-0 max-w-full text-xs font-medium">{t.zone}
            <select className="mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm"
              value={value(zone.id)} onChange={(event) => setSelected(event.target.value)}>
              {zones.map(({ id, label }) => <option key={value(id)} value={value(id)}>{label ?? t.unzoned}</option>)}
            </select>
          </label>
          <p className="min-w-0 break-words pb-1 text-xs text-[#6b6460]">{t.target} · {zone.targets.map((level) => `SL-${level}`).join(', ') || t.noTarget}</p>
        </div>
        {zone.missingTargets.length > 0 && <details className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <summary className="cursor-pointer font-medium">{t.missingTargets(zone.missingTargets.length)}</summary>
          <ul className="mt-2 space-y-1">
            {zone.missingTargets.map(({ id, label }) => <li key={id}><Link prefetch={false} href={componentHref(id)} className="break-words underline">{label}</Link></li>)}
          </ul>
        </details>}
        <div key={value(zone.id)} className="divide-y divide-[#eeeae4] rounded-md border border-[#eeeae4]">
          {zone.categories.map(({ category, rows, verified, needsEvidence, open }, index) => {
            const label = `FR ${index + 1} · ${t.categories[category]}`;
            if (!rows.length) return <div key={category} className="px-3 py-2 text-sm">
              <p className="font-medium">{label}</p><p className="text-xs text-[#6b6460]">{t.none}</p>
            </div>;
            return <details key={category} className="px-3 py-2 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">{label}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[#6b6460]">
                  <span>{t.verified(verified, rows.length)}</span>
                  {open > 0 && <span className="text-red-700">{t.open(open)}</span>}
                  {needsEvidence > 0 && <span className="text-amber-800">{t.needsEvidence(needsEvidence)}</span>}
                </span>
              </summary>
              <ul className="mt-2 divide-y divide-[#eeeae4] border-t border-[#eeeae4]">
                {rows.map((entry) => <li key={JSON.stringify([entry.component.id, entry.requirementId])} className="space-y-0.5 break-words py-2">
                  <p className="text-xs font-medium">{entry.requirementId} · {entry.title} ·{' '}
                    <Link prefetch={false} href={componentHref(entry.component.id)} className="text-indigo-700 underline">{entry.component.label}</Link>
                  </p>
                  <p className="text-xs text-[#6b6460]">{t.statuses[entry.status]}</p>
                  {entry.tests.length ? <ul className="text-xs text-[#6b6460]">
                    {entry.tests.map((test) => <li key={test.id}>{test.title} · {vt.testStatuses[test.status]}</li>)}
                  </ul> : <p className="text-xs text-[#6b6460]">{t.noTest}</p>}
                </li>)}
              </ul>
            </details>;
          })}
        </div>
      </> : <p className="text-sm text-[#6b6460]">{t.empty}</p>}
    </section>
  );
}
