'use client';

import Link from 'next/link';
import { useSbomArchitectureT } from '@/i18n/sbomArchitecture';
import type { SbomArchitectureComponent } from '@/utils/sbomArchitecture';

export function SbomLocations({ locations, live }: { locations: SbomArchitectureComponent[] | undefined; live: boolean }) {
  const t = useSbomArchitectureT();
  if (!locations) return <span className="text-[#9b9590]">—</span>;
  if (!locations.length) return <span className="text-[#6b6460]">{t.unassigned}</span>;

  const list = (
    <ul className="space-y-1">
      {locations.map((location) => (
        <li key={JSON.stringify([location.diagramId, location.componentId])}>
          {live ? (
            <Link href={`/diagram/${encodeURIComponent(location.diagramId)}?component=${encodeURIComponent(location.componentId)}`}
              aria-label={t.openInCanvas(location.name)} className="font-medium text-indigo-700 hover:underline">
              {location.name}
            </Link>
          ) : <span className="font-medium">{location.name}</span>}
          <span className="block text-[#6b6460]">
            {[location.diagramName, location.zone, location.exposure && t.exposure[location.exposure]].filter(Boolean).join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  );
  return locations.length < 4 ? list : (
    <details>
      <summary className="cursor-pointer text-indigo-700">{t.more(locations.length)}</summary>
      {list}
    </details>
  );
}
