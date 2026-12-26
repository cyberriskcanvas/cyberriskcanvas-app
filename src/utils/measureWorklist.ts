import type { Measure, SecurityTest } from '@/types';
import { iterDiagramComponents } from './diagramNodes';
import { isMeasureDeputyOn, readMeasurePlanning, type MeasureWorkItem } from '@/utils/measurePlanning';
import { measureVerificationStatus, readLinkedVerificationTests } from '@/utils/measureVerification';
import type { CiLatest } from '@/lib/ciTestStatus';

type MeasureDiagram = { id: string; name: string; nodes: unknown };

type MeasureEntry = {
  measure: Measure;
  tests: SecurityTest[];
  location: Pick<MeasureWorkItem, 'diagramId' | 'diagramName' | 'componentId' | 'componentLabel'>;
};

export function collectMeasureEntries(diagrams: MeasureDiagram[], assigneeId?: string, coverageDay?: string): MeasureEntry[] {
  return iterDiagramComponents(diagrams).flatMap(({ diagram, node, label }) => {
    if (!node.data) return [];
    const location = {
      diagramId: diagram.id, diagramName: diagram.name,
      componentId: node.id, componentLabel: label,
    };
    return (node.data.measures ?? [])
      .filter((measure) => assigneeId === undefined || measure.ownerUserId === assigneeId ||
        (coverageDay !== undefined && measure.deputy?.userId === assigneeId && isMeasureDeputyOn(measure.deputy, coverageDay)))
      .map((measure) => ({ measure, tests: node.data.securityTests ?? [], location }));
  });
}

function hasLinkedCiTest({ measure, tests }: Pick<MeasureEntry, 'measure' | 'tests'>) {
  return tests.some((test) => test.ciSource && measure.securityTestIds?.includes(test.id));
}

export function hasLinkedCiTests(entries: Pick<MeasureEntry, 'measure' | 'tests'>[]) {
  return entries.some(hasLinkedCiTest);
}

export function measureWorkItems(entries: MeasureEntry[], ci: CiLatest[] | null): MeasureWorkItem[] {
  return entries.map(({ measure, tests, location }) => {
    const plan = readMeasurePlanning(measure);
    const verificationTests = readLinkedVerificationTests(measure.securityTestIds, tests, ci);
    return {
      ...location, measureId: measure.id, title: measure.title, plan,
      verification: plan.riskAccepted ? 'not-applicable' : measureVerificationStatus(verificationTests, plan.status === 'mitigated'),
      verificationTests,
    };
  });
}
