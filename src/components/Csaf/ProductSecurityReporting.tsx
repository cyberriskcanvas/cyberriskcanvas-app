'use client';

import { useState } from 'react';
import { useDisclosuresT } from '@/i18n/disclosures';
import { CraIncidentTracker } from './CraIncidentTracker';
import { DisclosureCases } from './DisclosureCases';

export function ProductSecurityReporting({ projectId, projectName }: { projectId: string; projectName: string }) {
  const { t } = useDisclosuresT();
  const [psirt, setPsirt] = useState(false);
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">
      {([false, true] as const).map((value) => <button key={String(value)} type="button" aria-pressed={psirt === value}
        onClick={() => setPsirt(value)} className="rounded-lg border border-[#e5e1d8] px-3 py-1.5 text-xs font-medium aria-pressed:bg-[#1a1714] aria-pressed:text-white">
        {value ? t.psirt : t.cra}
      </button>)}
    </div>
    {psirt ? <DisclosureCases key={projectId} projectId={projectId} />
      : <CraIncidentTracker projectId={projectId} projectName={projectName} />}
  </div>;
}
