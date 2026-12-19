'use server';

import type { Server } from 'socket.io';
import { editActiveComponent, type ComponentEditTarget } from '@/lib/activeComponentEdit';
import type { Risk } from '@/types';
import { applyRiskEdit, parseRiskEdit, riskEditValues } from '@/utils/riskAssessment';

type Result = { status: 'saved' | 'conflict'; risk: Risk } | { status: 'invalid' | 'missing' | 'version-changed' };

export async function saveRiskAssessment(input: ComponentEditTarget & {
  riskId: string;
  expected: unknown;
  edit: unknown;
}): Promise<Result> {
  if (!input || [input.diagramId, input.versionId, input.componentId, input.riskId].some(
    (id) => typeof id !== 'string' || id.length === 0 || id.length > 200,
  )) return { status: 'invalid' };
  const edit = parseRiskEdit(input.edit);
  const expected = parseRiskEdit(input.expected);
  if (!edit || !expected) return { status: 'invalid' };

  const result = await editActiveComponent<Result>(input, (data, user) => {
    const risks = data.risks;
    const current = risks?.find((risk) => risk.id === input.riskId);
    if (!risks || !current) return { result: { status: 'missing' } };
    const currentEdit = riskEditValues(current);
    // Older clients omit the target. An explicit null from the form clears it.
    const expectedTarget = expected.targetRisk === undefined ? currentEdit.targetRisk : expected.targetRisk;
    if (JSON.stringify(currentEdit) !== JSON.stringify({ ...expected, targetRisk: expectedTarget })) {
      return { result: { status: 'conflict', risk: current } };
    }

    const targetRisk = edit.targetRisk === undefined ? currentEdit.targetRisk : edit.targetRisk;
    const risk = applyRiskEdit(current, { ...edit, targetRisk }, {
      assessedBy: user.name || user.email || user.id,
      assessedAt: new Date().toISOString(),
    });
    return {
      result: { status: 'saved', risk },
      patch: { risks: risks.map((entry) => entry.id === risk.id ? risk : entry) },
    };
  });

  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('risk-saved', {
      componentId: input.componentId, risk: result.risk,
    });
  }
  return result;
}
