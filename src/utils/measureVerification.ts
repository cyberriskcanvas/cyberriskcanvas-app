import { effectiveTestStatus, type CiLatest } from '@/lib/ciTestStatus';
import type { DiagramNode, Measure, SecurityTest, SecurityTestStatus } from '@/types';
import { preserveMeasurePlanning } from './measurePlanning';

export type VerificationStatus = 'not-applicable' | 'unlinked' | 'pending' | 'verified' | 'failed' | 'missing' | 'unknown';
export type VerificationTest = Pick<SecurityTest, 'id' | 'title' | 'requirementId' | 'ciSource'> & {
  status: SecurityTestStatus | 'missing';
};

export function getMeasureVerification(
  measure: Measure,
  tests: SecurityTest[],
  ciLatest: CiLatest[] = [],
): { status: VerificationStatus; tests: VerificationTest[] } {
  if (measure.riskAccepted || measure.status === 'risk-accepted') return { status: 'not-applicable', tests: [] };
  const byId = new Map(tests.map((test) => [test.id, test]));
  const linked: VerificationTest[] = [...new Set(measure.securityTestIds)].map((id) => {
    const test = byId.get(id);
    if (!test) return { id, title: id, status: 'missing' };
    return {
      id, title: test.title, requirementId: test.requirementId, ciSource: test.ciSource,
      status: effectiveTestStatus(test, ciLatest),
    };
  });
  if (!linked.length) return { status: 'unlinked', tests: linked };
  if (linked.some((test) => test.status === 'failed')) return { status: 'failed', tests: linked };
  if (linked.some((test) => test.status === 'missing')) return { status: 'missing', tests: linked };
  const verified = measure.status === 'mitigated' && linked.every((test) => test.status === 'passed');
  return { status: verified ? 'verified' : 'pending', tests: linked };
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
