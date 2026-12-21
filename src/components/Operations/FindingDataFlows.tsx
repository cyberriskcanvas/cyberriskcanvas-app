'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSbomArchitectureT } from '@/i18n/sbomArchitecture';
import { collectSbomDataFlows, sbomDataFlowKey, type SbomArchitectureComponent } from '@/utils/sbomArchitecture';

export function FindingDataFlows({ locations, live }: { locations: SbomArchitectureComponent[] | undefined; live: boolean }) {
  const t = useSbomArchitectureT();
  const [open, setOpen] = useState(false);
  const flows = useMemo(() => collectSbomDataFlows(locations), [locations]);
  if (flows.length === 0) return null;

  return (
    <details className="mt-1.5 min-w-32 max-w-64" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-indigo-700 hover:underline">{t.dataFlows(flows.length)}</summary>
      {open && <div className="mt-1.5 space-y-1.5 break-words leading-relaxed text-[#3d3a36]">
        <p>{t.dataFlowScope}</p>
        <ul className="max-h-52 space-y-1.5 overflow-y-auto">
          {flows.map((flow) => {
            const direction = `${flow.sourceName} → ${flow.targetName}`;
            const title = flow.label ?? direction;
            return (
              <li key={sbomDataFlowKey(flow)}>
                {live ? (
                  <Link href={`/diagram/${encodeURIComponent(flow.diagramId)}?connection=${encodeURIComponent(flow.id)}`}
                    prefetch={false} aria-label={t.openDataFlow(title)} className="font-medium text-indigo-700 hover:underline">
                    {title}
                  </Link>
                ) : <p className="font-medium">{title}</p>}
                <p className="text-[#6b6460]">{flow.label ? `${flow.diagramName} · ${direction}` : flow.diagramName}</p>
                {flow.description && flow.description !== title && <p>{flow.description}</p>}
              </li>
            );
          })}
        </ul>
      </div>}
    </details>
  );
}
