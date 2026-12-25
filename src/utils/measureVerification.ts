import { effectiveTestStatus, type CiLatest } from '@/lib/ciTestStatus';
import type { DiagramNode, Measure, SecurityTest, SecurityTestStatus } from '@/types';
import { preserveMeasurePlanning } from './measurePlanning';

export type VerificationStatus = 'not-applicable' | 'unlinked' | 'pending' | 'verified' | 'failed' | 'missing' | 'unknown';
export type VerificationTest = Pick<SecurityTest, 'id' | 'title' | 'requirementId' | 'ciSource'> & {
  status: SecurityTestStatus | 'missing' | 'unknown';
};

export function measureVerificationStatus(linked: VerificationTest[], implemented: boolean): VerificationStatus {
  if (!linked.length) return 'unlinked';
  if (linked.some((test) => test.status === 'unknown')) return 'unknown';
  if (linked.some((test) => test.status === 'failed')) return 'failed';
  if (linked.some((test) => test.status === 'missing')) return 'missing';
  return implemented && linked.every((test) => test.status === 'passed') ? 'verified' : 'pending';
}

export function readLinkedVerificationTests(
  testIds: Measure['securityTestIds'],
  tests: SecurityTest[],
  ciLatest: CiLatest[] | null = [],
): VerificationTest[] {
  const byId = new Map(tests.map((test) => [test.id, test]));
  return [...new Set(testIds)].map((id) => {
    const test = byId.get(id);
    if (!test) return { id, title: id, status: 'missing' };
    return {
      id, title: test.title, requirementId: test.requirementId, ciSource: test.ciSource,
      status: ciLatest === null && test.ciSource ? 'unknown' : effectiveTestStatus(test, ciLatest ?? []),
    };
  });
}

export function getMeasureVerification(
  measure: Measure,
  tests: SecurityTest[],
  ciLatest: CiLatest[] | null = [],
): { status: VerificationStatus; tests: VerificationTest[] } {
  if (measure.riskAccepted || measure.status === 'risk-accepted') return { status: 'not-applicable', tests: [] };
  const linked = readLinkedVerificationTests(measure.securityTestIds, tests, ciLatest);
  return { status: measureVerificationStatus(linked, measure.status === 'mitigated'), tests: linked };
}

export function parseLinkedIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  if (value.some((id) => typeof id !== 'string' || id.length === 0 || id.length > 200)) return null;
  return [...new Set<string>(value)].sort();
}

/** Canvas autosaves can arrive with an older copy of fields saved through scoped actions. */
export function preserveTraceabilityState(incoming: DiagramNode[], current: DiagramNode[]): DiagramNode[] {
  const byId = new Map(current.map((node) => [node.id, node]));
  return incoming.map((node) => {
    const saved = byId.get(node.id);
    if (!saved) return node;
    const savedMeasures = new Map(saved.data.measures?.map((measure) => [measure.id, measure]));
    const measures = node.data.measures?.map((measure) => {
      const savedMeasure = savedMeasures.get(measure.id);
      return savedMeasure ? {
        ...preserveMeasurePlanning(measure, savedMeasure),
        securityTestIds: savedMeasure.securityTestIds,
        securityRequirementIds: savedMeasure.securityRequirementIds,
      } : measure;
    });
    return { ...node, data: { ...node.data, measures, securityTests: saved.data.securityTests, sbomComponentKeys: saved.data.sbomComponentKeys } };
  });
}
