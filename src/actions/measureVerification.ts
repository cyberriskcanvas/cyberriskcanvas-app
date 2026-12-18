'use server';

import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import { parseLinkedIds } from '@/utils/measureVerification';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import type { Measure } from '@/types';

type Result = { status: 'saved' | 'conflict'; measure: Measure } |
  { status: 'missing' | 'invalid' | 'version-changed' | 'tests-changed' | 'requirements-changed' };

export async function saveMeasureLinks(input: ComponentEditTarget & {
  measureId: string;
  expected: { testIds: unknown; requirementIds: unknown };
  links: { testIds: unknown; requirementIds: unknown };
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.measureId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  )) return { status: 'invalid' };
  const expectedTests = parseLinkedIds(input.expected?.testIds);
  const expectedRequirements = parseLinkedIds(input.expected?.requirementIds);
  const testIds = parseLinkedIds(input.links?.testIds);
  const requirementIds = parseLinkedIds(input.links?.requirementIds);
  if (!expectedTests || !expectedRequirements || !testIds || !requirementIds) return { status: 'invalid' };

  const result = await editActiveComponent<Result>(input, (data, _user, catalogue) => {
    const measures = data.measures ?? [];
    const current = measures.find((measure) => measure.id === input.measureId);
    if (!current) return { result: { status: 'missing' } };
    if (current.riskAccepted || current.status === 'risk-accepted') return { result: { status: 'invalid' } };
    const originalTests = parseLinkedIds(current.securityTestIds ?? []);
    const originalRequirements = parseLinkedIds(current.securityRequirementIds ?? []);
    if (JSON.stringify(originalTests) !== JSON.stringify(expectedTests) ||
      JSON.stringify(originalRequirements) !== JSON.stringify(expectedRequirements)) {
      return { result: { status: 'conflict', measure: current } };
    }
    const known = new Set((data.securityTests ?? []).map((test) => test.id));
    if (testIds.some((id) => !known.has(id))) return { result: { status: 'tests-changed' } };
    const linkable = new Set(readSecurityRequirements(catalogue)
      .filter((entry) => !entry.archived || expectedRequirements.includes(entry.id)).map((entry) => entry.id));
    if (requirementIds.some((id) => !linkable.has(id))) return { result: { status: 'requirements-changed' } };
    const measure = { ...current, securityTestIds: testIds, securityRequirementIds: requirementIds };
    return {
      result: { status: 'saved', measure },
      patch: { measures: measures.map((entry) => entry === current ? measure : entry) },
    };
  });

  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('measure-links-saved', {
      componentId: input.componentId, measureId: input.measureId,
      testIds: result.measure.securityTestIds ?? [], requirementIds: result.measure.securityRequirementIds ?? [],
    });
  }
  return result;
}
