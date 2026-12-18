'use server';

import type { Server } from 'socket.io';
import { assertDiagramWriteAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { bufferDiagram, readBufferedDiagramPatches, withDiagramWriteLock } from '@/lib/redis';
import type { DiagramNode, Risk } from '@/types';
import { applyRiskEdit, parseRiskEdit, riskEditValues } from '@/utils/riskAssessment';

type Result = { status: 'saved' | 'conflict'; risk: Risk } | { status: 'invalid' | 'missing' | 'version-changed' };

export async function saveRiskAssessment(input: {
  diagramId: string;
  versionId: string;
  componentId: string;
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

  const session = await requireSession();
  await assertDiagramWriteAccess(input.diagramId, session.user.id);
  const result = await withDiagramWriteLock(input.diagramId, async (tx): Promise<Result> => {
    const pending = (await readBufferedDiagramPatches([input.diagramId])).get(input.diagramId);
    const diagram = await tx.diagram.findUniqueOrThrow({
      where: { id: input.diagramId },
      select: { projectId: true, nodes: true },
    });
    const active = await tx.projectVersion.findFirst({
      where: { id: input.versionId, projectId: diagram.projectId, status: 'active' },
      select: { id: true },
    });
    if (!active) return { status: 'version-changed' };

    const stored = pending?.nodes ?? diagram.nodes;
    if (!Array.isArray(stored)) return { status: 'missing' };
    const nodes = stored as unknown as DiagramNode[];
    const component = nodes.find((node) => node.id === input.componentId);
    const risks = component?.data.risks;
    const current = risks?.find((risk) => risk.id === input.riskId);
    if (!component || !risks || !current) return { status: 'missing' };
    if (JSON.stringify(riskEditValues(current)) !== JSON.stringify(expected)) {
      return { status: 'conflict', risk: current };
    }

    const risk = applyRiskEdit(current, edit, {
      assessedBy: session.user.name || session.user.email || session.user.id,
      assessedAt: new Date().toISOString(),
    });
    const updated = nodes.map((node) => node.id === component.id
      ? { ...node, data: { ...node.data, risks: risks.map((entry) => entry.id === risk.id ? risk : entry) } }
      : node);
    await bufferDiagram(input.diagramId, { nodes: updated }, session.user.id, tx, { strict: true });
    return { status: 'saved', risk };
  });

  if (result.status === 'saved') {
    (globalThis as { io?: Server }).io?.to(input.diagramId).emit('risk-saved', {
      componentId: input.componentId, risk: result.risk,
    });
  }
  return result;
}
