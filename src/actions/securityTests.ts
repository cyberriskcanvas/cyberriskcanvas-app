'use server';

import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { emitDiagramEvent } from '@/lib/diagramEvents';
import type { NodeData, SecurityTest } from '@/types';
import { parseSecurityTests, securityTestsRevision } from '@/utils/securityTestEdits';
import { libraryUpdatePayload } from '@/utils/componentLibraryUpdates';
import { isRecordId } from '@/utils/validation';

type Result = { status: 'saved'; tests: SecurityTest[] } | { status: 'conflict'; tests: SecurityTest[]; library: Partial<NodeData> } |
  { status: 'missing' | 'invalid' | 'version-changed' };

export async function saveSecurityTests(input: ComponentEditTarget & {
  expected: unknown;
  tests: unknown;
}): Promise<Result> {
  if (!input || ![input.diagramId, input.versionId, input.componentId].every((id) => isRecordId(id)) || typeof input.expected !== 'string') {
    return { status: 'invalid' };
  }
  const tests = parseSecurityTests(input.tests);
  if (!tests) return { status: 'invalid' };
  const result = await editActiveComponent<Result>(input, (data) => {
    const current = data.securityTests ?? [];
    if (securityTestsRevision(current, data.componentLibrary) !== input.expected) {
      return { result: { status: 'conflict', tests: current, library: libraryUpdatePayload(data) } };
    }
    return { result: { status: 'saved', tests }, patch: { securityTests: tests } };
  });
  if (result.status === 'saved') {
    emitDiagramEvent(input.diagramId, 'security-tests-saved', {
      componentId: input.componentId, tests: result.tests,
    });
  }
  return result;
}
