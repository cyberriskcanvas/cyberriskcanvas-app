'use server';

import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { parseTestIds } from '@/utils/measureVerification';
import type { Measure } from '@/types';

type Result = { status: 'saved' | 'conflict'; measure: Measure } |
  { status: 'missing' | 'invalid' | 'version-changed' | 'tests-changed' };

export async function saveMeasureTests(input: ComponentEditTarget & {
  measureId: string;
  expected: unknown;
  testIds: unknown;
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.measureId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  )) return { status: 'invalid' };
  const expected = parseTestIds(input.expected);
  const testIds = parseTestIds(input.testIds);
  if (!expected || !testIds) return { status: 'invalid' };

  const result = await editActiveComponent<Result>(input, (data) => {
    const measures = data.measures ?? [];
    const current = measures.find((measure) => measure.id === input.measureId);
    if (!current) return { result: { status: 'missing' } };
    if (current.riskAccepted || current.status === 'risk-accepted') return { result: { status: 'invalid' } };
    const original = parseTestIds(current.securityTestIds ?? []);
    if (JSON.stringify(original) !== JSON.stringify(expected)) {
      return { result: { status: 'conflict', measure: current } };
    }
    const known = new Set((data.securityTests ?? []).map((test) => test.id));
    if (testIds.some((id) => !known.has(id))) return { result: { status: 'tests-changed' } };
    const measure = { ...current, securityTestIds: testIds };
    return {
      result: { status: 'saved', measure },
      patch: { measures: measures.map((entry) => entry === current ? measure : entry) },
    };
  });

  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('measure-tests-saved', {
      componentId: input.componentId, measureId: input.measureId, testIds: result.measure.securityTestIds ?? [],
    });
  }
  return result;
}
