'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useIecConduitsT } from '@/i18n/iecConduits';
import { useIecZoneGapsT } from '@/i18n/iecZoneGaps';
import { useVerificationT } from '@/i18n/verification';
import type { CiLatest } from '@/lib/ciTestStatus';
import type { DiagramEdge, DiagramNode } from '@/types';
import { conduitContexts, conduitControlResults, type ConduitContext } from '@/utils/iecConduits';

function nameOf(context: ConduitContext) {
  const label = typeof context.edge.label === 'string' ? context.edge.label.trim() : '';
  return [context.endpoints.join(' → '), label].filter(Boolean).join(' · ');
}

export function IecConduitGaps({ diagramId, nodes, edges, ciLatest }: {
  diagramId: string; nodes: DiagramNode[]; edges: DiagramEdge[]; ciLatest: CiLatest[];
}) {
  const t = useIecConduitsT();
  const zonesT = useIecZoneGapsT();
  const vt = useVerificationT();
  const heading = useId();
  const [selected, setSelected] = useState('');
  const conduits = useMemo(() => conduitContexts(nodes, edges), [nodes, edges]);
  const current = conduits.find(({ edge }) => edge.id === selected) ?? conduits[0];
  const result = current ? conduitControlResults(current, ciLatest) : null;

  return (
    <section aria-labelledby={heading} className="space-y-3 rounded-xl border border-[#e5e1d8] bg-white p-4 sm:p-5">
      <h3 id={heading} className="text-sm font-semibold text-[#1a1917]">{t.title}</h3>
      {current && result ? <>
        <p className="text-xs text-[#6b6460]">{t.scope}</p>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <label className="min-w-0 max-w-full text-xs font-medium">{t.conduit}
            <select className="mt-1 block w-full min-w-0 rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm"
              value={current.edge.id} onChange={(event) => setSelected(event.target.value)}>
              {conduits.map((context) => <option key={context.edge.id} value={context.edge.id}>{nameOf(context)}</option>)}
            </select>
          </label>
          <Link prefetch={false} href={`/diagram/${encodeURIComponent(diagramId)}?${new URLSearchParams({ connection: current.edge.id })}`}
            className="pb-1 text-sm font-medium text-indigo-700 underline">{t.openConnection}</Link>
        </div>
        <p className="break-words text-xs text-[#6b6460]">{current.zones.map((zone) => zone ?? t.outside).join(' → ')} ·{' '}
          {result.target ? `${t.target} SL-${result.target}` : t.noTarget}
        </p>
        {result.outdated && <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">{t.needsReview}</p>}
        {result.target && <div key={current.edge.id} className="divide-y divide-[#eeeae4] rounded-md border border-[#eeeae4]">
          {result.groups.map(({ category, rows }, index) => {
            const label = `FR ${index + 1} · ${zonesT.categories[category]}`;
            const applicable = rows.filter(({ status }) => status !== 'excluded');
            const passed = applicable.filter(({ status }) => status === 'verified').length;
            if (!rows.length) return <div key={category} className="px-3 py-2 text-sm">
              <p className="font-medium">{label}</p><p className="text-xs text-[#6b6460]">{zonesT.none}</p>
            </div>;
            return <details key={category} className="px-3 py-2 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">{label}</span>
                <span className="mt-0.5 block text-xs text-[#6b6460]">{applicable.length ? zonesT.verified(passed, applicable.length) : zonesT.none}</span>
              </summary>
              <ul className="mt-2 divide-y divide-[#eeeae4] border-t border-[#eeeae4]">
                {rows.map(({ requirement, status, control, evidence, testStatus }) => <li key={requirement.id} className="space-y-0.5 break-words py-2 text-xs">
                  <p className="font-medium">{requirement.id} · {requirement.title}</p>
                  <p className="text-[#6b6460]">{t.statuses[status]}</p>
                  {evidence && testStatus && <p className="text-[#6b6460]">{evidence.label} · {evidence.test.title} · {vt.testStatuses[testStatus]}</p>}
                  {!evidence && control?.kind === 'test' && <p className="text-[#6b6460]">{t.missingTest}</p>}
                  {control?.kind === 'excluded' && <p className="whitespace-pre-wrap text-[#6b6460]">{control.reason}</p>}
                </li>)}
              </ul>
            </details>;
          })}
        </div>}
      </> : <p className="text-sm text-[#6b6460]">{t.empty}</p>}
    </section>
  );
}
