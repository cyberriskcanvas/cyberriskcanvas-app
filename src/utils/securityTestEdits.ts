import type { NodeData, SecurityTest } from '@/types';
import { isRecordId } from './validation';

const ciSources: ReadonlySet<unknown> = new Set(['sbom', 'sast', 'secrets', 'vulnscan', 'dast', 'tls', 'ports']);
const testStatuses: ReadonlySet<unknown> = new Set(['passed', 'failed', 'untested']);
const validText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit;

export function securityTestsRevision(tests: SecurityTest[], library?: NodeData['componentLibrary']): string {
  return JSON.stringify(tests.map((test) => [
    test.id, test.title, test.targetComponent, test.precondition, test.testSteps, test.expectedResult,
    test.status, test.threatId, test.requirementId, test.source, test.ciSource, library?.updated?.securityTests?.[test.id]?.fields.status ?? 0,
  ]));
}

export function parseSecurityTests(value: unknown): SecurityTest[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  const parsed: SecurityTest[] = [];
  const ids = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { id, title, targetComponent, precondition, testSteps, expectedResult, status, threatId, requirementId, source, ciSource } = entry;
    if (!isRecordId(id) || ids.has(id) || !validText(title, 1000) || !title.trim()) return null;
    if (!validText(targetComponent, 1000) || !validText(precondition, 10000) || !validText(expectedResult, 10000)) return null;
    if (!Array.isArray(testSteps) || testSteps.length > 250 || testSteps.some((step) => !validText(step, 10000))) return null;
    if (!testStatuses.has(status) || (source !== 'auto' && source !== 'manual')) return null;
    if (threatId !== undefined && (!validText(threatId, 200) || threatId.includes('\0'))) return null;
    if (requirementId !== undefined && (!validText(requirementId, 200) || requirementId.includes('\0'))) return null;
    if (ciSource !== undefined && !ciSources.has(ciSource)) return null;
    ids.add(id);
    parsed.push({ id, title, targetComponent, precondition, testSteps, expectedResult, status, threatId, requirementId, source, ciSource });
  }
  return parsed;
}
