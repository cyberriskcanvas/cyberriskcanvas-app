import { getRequirementsForSL, type SLLevel } from '@/data/iec62443';
import { effectiveTestStatus, type CiLatest } from '@/lib/ciTestStatus';
import type { DiagramNode, SecurityTestStatus } from '@/types';
import { zonesOf } from './modelCheck';

export const iecFoundationalRequirements = ['IAC', 'UC', 'SI', 'DC', 'RDF', 'TRE', 'RA'] as const;
export type IecFoundationalRequirement = (typeof iecFoundationalRequirements)[number];

type ComponentReference = { id: string; label: string };
export type IecZoneControl = {
  component: ComponentReference;
  requirementId: string;
  title: string;
  status: 'open' | 'needs-evidence' | 'verified';
  tests: { id: string; title: string; status: SecurityTestStatus }[];
};

function targetLevel(value: unknown): SLLevel | null {
  if (value === 'SL-1') return 1;
  if (value === 'SL-2') return 2;
  if (value === 'SL-3') return 3;
  if (value === 'SL-4') return 4;
  return null;
}

export function collectIecZoneGaps(nodes: DiagramNode[], runs: CiLatest[]) {
  const zones = zonesOf(nodes);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const components = nodes.filter((node) => node.data && (node.type === 'hardware' || node.type === 'software'));
  const membersByZone = Map.groupBy(components, (node) => zones.get(node.id) ?? null);
  return [...membersByZone].map(([id, members]) => {
    const targets = new Set<SLLevel>();
    const missingTargets: ComponentReference[] = [];
    const controls = new Map<string, IecZoneControl[]>();
    for (const { id, data } of members) {
      const component = { id, label: data.label || id };
      const sl = targetLevel(data.securityLevel);
      if (!sl) { missingTargets.push(component); continue; }
      targets.add(sl);
      const mappings = new Map((data.iec62443 ?? []).map(({ requirementId, status }) => [requirementId, status]));
      const testsByRequirement = Map.groupBy(data.securityTests ?? [], (test) => test.requirementId);
      for (const requirement of getRequirementsForSL(sl, data.iecPart === '3-3' ? '3-3' : '4-2')) {
        const mapping = mappings.get(requirement.id);
        if (mapping === 'not-applicable') continue;
        const tests = (testsByRequirement.get(requirement.id) ?? []).map((test) => ({
          id: test.id, title: test.title, status: effectiveTestStatus(test, runs),
        }));
        const status = mapping !== 'compliant' ? 'open' : tests.length && tests.every((test) => test.status === 'passed') ? 'verified' : 'needs-evidence';
        const rows = controls.get(requirement.category) ?? [];
        rows.push({ component, requirementId: requirement.id, title: requirement.title, status, tests });
        controls.set(requirement.category, rows);
      }
    }
    return {
      id, label: id ? byId.get(id)?.data.label || id : null, targets: [...targets].sort((a, b) => a - b), missingTargets,
      categories: iecFoundationalRequirements.map((category) => {
        const rows = controls.get(category) ?? [];
        return {
          category, rows,
          verified: rows.filter(({ status }) => status === 'verified').length,
          needsEvidence: rows.filter(({ status }) => status === 'needs-evidence').length,
          open: rows.filter(({ status }) => status === 'open').length,
        };
      }),
    };
  }).sort((a, b) => a.label === null ? 1 : b.label === null ? -1 : a.label.localeCompare(b.label));
}
