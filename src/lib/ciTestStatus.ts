import type { SecurityTest, SecurityTestStatus } from '@/types';

export type CiLatest = { source: string; result: string };

export function readFrozenCiTestRuns(value: unknown): CiLatest[] | null {
  if (!Array.isArray(value)) return null;
  const runs: CiLatest[] = [];
  for (const run of value) {
    if (!run || typeof run.source !== 'string' || (run.result !== 'ok' && run.result !== 'findings')) return null;
    runs.push({ source: run.source, result: run.result });
  }
  return runs;
}

/**
 * Status of a security test that is linked to a CI source: all newest runs ok -> passed,
 * any run with findings -> failed, no run yet -> untested.
 * The editor and reports resolve CI results for the current version at read time.
 */
export function effectiveTestStatus(test: Pick<SecurityTest, 'status' | 'ciSource'>, latest: CiLatest[]): SecurityTestStatus {
  if (!test.ciSource) return test.status;
  const runs = latest.filter((l) => l.source === test.ciSource);
  if (runs.length === 0) return 'untested';
  return runs.every((r) => r.result === 'ok') ? 'passed' : 'failed';
}
