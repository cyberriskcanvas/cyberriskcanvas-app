'use client';

import { useState } from 'react';
import { hasActionableRemediation } from '@/lib/remediation';
import type { FindingPriorityLabels } from '@/i18n/findingPriority';
import type { assessFindingPriority } from '@/utils/findingPriority';
import type { SbomArchitectureComponent } from '@/utils/sbomArchitecture';

const color = {
  urgent: 'text-red-700', high: 'text-orange-800', review: 'text-amber-900', normal: 'text-indigo-700', closed: 'text-[#6b6460]',
};

export function FindingPriorityDetails({ assessment, locations, remediation, t }: {
  assessment: ReturnType<typeof assessFindingPriority>;
  locations: SbomArchitectureComponent[] | undefined;
  remediation: string | null | undefined;
  t: FindingPriorityLabels;
}) {
  const [open, setOpen] = useState(false);
  const components = open ? locations?.filter(({ assets, verifiedMeasures }) => assets.length || verifiedMeasures > 0) ?? [] : [];
  return (
    <details className="mt-1 min-w-32 text-xs" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={`cursor-pointer font-medium ${color[assessment.level]}`}>{t.levels[assessment.level]}</summary>
      {open && <div className="mt-1 max-w-64 space-y-1.5 break-words leading-relaxed text-[#3d3a36]">
        <p>{t.rules[assessment.rule]}</p>
        {assessment.level !== 'closed' && (locations === undefined ? <p>{t.contextUnavailable}</p> : locations.length === 0 ? <p>{t.unassigned}</p> : null)}
        {hasActionableRemediation(remediation) && <p>{t.remediation}</p>}
        {components.length > 0 && (
          <div className="space-y-1.5">
            <p>{t.localContext}</p>
            <ul className="max-h-48 space-y-1.5 overflow-y-auto">
              {components.map(({ diagramId, diagramName, componentId, name, assets, verifiedMeasures }) => (
                <li key={JSON.stringify([diagramId, componentId])}>
                  <p className="font-medium">{name} · {diagramName}</p>
                  {assets.length > 0 && <ul>
                    {[...assets].sort((a, b) => (b.protectionNeed ?? 0) - (a.protectionNeed ?? 0)).map((asset) => (
                      <li key={asset.id}>
                        {asset.name} · {asset.protectionNeed === null ? t.unknownProtection : t.protectionNeed(asset.protectionNeed)}
                      </li>
                    ))}
                  </ul>}
                  {verifiedMeasures > 0 && <p>{t.verifiedMeasures(verifiedMeasures)}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>}
    </details>
  );
}
