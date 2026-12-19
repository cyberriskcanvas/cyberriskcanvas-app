import type { DiagramNode, Measure, SecurityTest } from '@/types';
import { readMeasurePlanning, type MeasureWorkItem } from '@/utils/measurePlanning';
import { getMeasureVerification } from '@/utils/measureVerification';
import type { CiLatest } from '@/lib/ciTestStatus';

type MeasureDiagram = { id: string; name: string; nodes: unknown };

type MeasureEntry = {
  measure: Measure;
  tests: SecurityTest[];
  location: Pick<MeasureWorkItem, 'diagramId' | 'diagramName' | 'componentId' | 'componentLabel'>;
};

export function collectMeasureEntries(diagrams: MeasureDiagram[], ownerUserId?: string): MeasureEntry[] {
  return diagrams.flatMap((diagram) => {
    const nodes = Array.isArray(diagram.nodes) ? diagram.nodes as DiagramNode[] : [];
    return nodes.flatMap((node) => {
      if (!node.data || node.type === 'boundary' || node.type === 'note') return [];
      const location = {
        diagramId: diagram.id, diagramName: diagram.name,
        componentId: node.id, componentLabel: node.data.label || node.id,
      };
      return (node.data.measures ?? [])
        .filter((measure) => ownerUserId === undefined || measure.ownerUserId === ownerUserId)
        .map((measure) => ({ measure, tests: node.data.securityTests ?? [], location }));
    });
  });
}

function hasLinkedCiTest({ measure, tests }: MeasureEntry) {
  return tests.some((test) => test.ciSource && measure.securityTestIds?.includes(test.id));
}

export function hasLinkedCiTests(entries: MeasureEntry[]) {
  return entries.some(hasLinkedCiTest);
}

export function measureWorkItems(entries: MeasureEntry[], ci: CiLatest[] | null): MeasureWorkItem[] {
  return entries.map((entry) => {
    const { measure, tests, location } = entry;
    const plan = readMeasurePlanning(measure);
    if (ci === null && !plan.riskAccepted && hasLinkedCiTest(entry)) {
      return { ...location, measureId: measure.id, title: measure.title, plan, verification: 'unknown', verificationWhenMitigated: 'unknown' };
    }
    return {
      ...location, measureId: measure.id, title: measure.title, plan,
      verification: getMeasureVerification(measure, tests, ci ?? []).status,
      verificationWhenMitigated: plan.riskAccepted ? 'not-applicable'
        : getMeasureVerification({ ...measure, status: 'mitigated' }, tests, ci ?? []).status,
    };
  });
}
