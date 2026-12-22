'use server';

import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import type { NodeData, SecurityTest } from '@/types';
import { parseSecurityTests, securityTestsRevision } from '@/utils/securityTestEdits';
import { libraryUpdatePayload } from '@/utils/componentLibraryUpdates';

type Result = { status: 'saved'; tests: SecurityTest[] } | { status: 'conflict'; tests: SecurityTest[]; library: Partial<NodeData> } |
  { status: 'missing' | 'invalid' | 'version-changed' };

export async function saveSecurityTests(input: ComponentEditTarget & {
  expected: unknown;
  tests: unknown;
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  ) || typeof input.expected !== 'string') return { status: 'invalid' };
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
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('security-tests-saved', {
      componentId: input.componentId, tests: result.tests,
    });
  }
  return result;
}
