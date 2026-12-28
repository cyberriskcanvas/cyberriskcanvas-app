'use client';

import { useEffect, useId, useState } from 'react';
import { getProjectAssignees } from '@/actions/projectAssignees';
import { useProjectAssigneesT } from '@/i18n/projectAssignees';

export function ProjectAssigneeField({ projectId, label, value, assigned, onChange }: {
  projectId: string;
  label: string;
  value: string | null;
  assigned: { id: string | null; label?: string };
  onChange: (value: string | null) => void;
}) {
  const t = useProjectAssigneesT();
  const id = useId();
  const [assignees, setAssignees] = useState<Awaited<ReturnType<typeof getProjectAssignees>> | 'failed' | null>(null);

  useEffect(() => {
    let active = true;
    getProjectAssignees(projectId).then(
      (members) => { if (active) setAssignees(members); },
      () => { if (active) setAssignees('failed'); },
    );
    return () => { active = false; };
  }, [projectId]);

  const members = Array.isArray(assignees) ? assignees : [];
  const names = new Map<string, number>();
  for (const { name } of members) names.set(name, (names.get(name) ?? 0) + 1);
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <select id={id} value={value ?? ''} disabled={!Array.isArray(assignees)}
        onChange={(event) => onChange(event.target.value || null)}
        className="mt-1 block w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm">
        <option value="">{t.unassigned}</option>
        {assigned.id && !members.some((member) => member.id === assigned.id) &&
          <option value={assigned.id}>{assigned.label || assigned.id}</option>}
        {members.map(({ id, name, email }) => (
          <option key={id} value={id}>{name && names.get(name) === 1 ? name : [name, email].filter(Boolean).join(' · ')}</option>
        ))}
      </select>
      {!Array.isArray(assignees) && <p role="status" className="mt-1 text-xs text-[#6b6460]">
        {assignees === 'failed' ? t.failed : t.loading}
      </p>}
    </div>
  );
}
