import { createHash } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import type { DiagramEdge, DiagramNode, SecurityTest } from '@/types';
import { effectiveTestStatus, type CiLatest } from './ciTestStatus';
import { collectIecZoneGaps } from '@/utils/iecZoneGaps';
import { conduitContexts, conduitControlResults } from '@/utils/iecConduits';
import { iecLevelKey, iecLevels, type IecLevelScope } from '@/utils/iecSecurityLevels';
import { zonesOf } from '@/utils/modelCheck';

export type IecLevelBasisScope = Omit<IecLevelScope, 'rows'> & { rows: Omit<IecLevelScope['rows'][number], 'record'>[] };

function basis(common: unknown, controls: unknown) {
  return createHash('sha256').update(JSON.stringify([1, common, controls])).digest('hex');
}

function testBasis(test: SecurityTest | undefined, runs: CiLatest[]) {
  return test && [test.id, test.requirementId, test.targetComponent, test.precondition, test.testSteps, test.expectedResult,
    test.ciSource, effectiveTestStatus(test, runs)];
}

function nodeBasis(node: DiagramNode) {
  const data = node.data;
  return [node.id, node.type, data.componentType, data.version, data.scope, data.securityLevel, data.iecPart,
    data.exposure, data.authentication, data.personalData];
}

function connectionBasis(edge: DiagramEdge) {
  return [edge.id, edge.source, edge.target, edge.sourceHandle, edge.targetHandle, edge.data?.protocol,
    edge.data?.port, edge.data?.encrypted, edge.data?.description];
}

export function iecLevelBasisScopes(nodes: DiagramNode[], edges: DiagramEdge[], runs: CiLatest[]): IecLevelBasisScope[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const zoneIds = zonesOf(nodes);
  const membersByZone = Map.groupBy(nodes.filter((node) => node.type === 'hardware' || node.type === 'software'),
    (node) => zoneIds.get(node.id) ?? null);
  const zones: IecLevelBasisScope[] = collectIecZoneGaps(nodes, runs).flatMap((zone) => {
    if (!zone.id || !zone.label) return [];
    const members = membersByZone.get(zone.id) ?? [];
    const memberIds = new Set(members.map(({ id }) => id));
    const profile = byId.get(zone.id)?.data.zoneProfile;
    const common = [
      members.map(nodeBasis).sort(),
      edges.filter(({ source, target }) => memberIds.has(source) || memberIds.has(target))
        .map((edge) => [connectionBasis(edge), zoneIds.get(edge.source), zoneIds.get(edge.target)]).sort(),
      profile?.preset, Array.isArray(profile?.assumptions) ? profile.assumptions.toSorted() : null,
      profile && [profile.bsiEnvironment?.interface, profile.bsiEnvironment?.access, profile.bsiEnvironment?.userCapability],
    ];
    const rows = zone.categories.map(({ category, rows }) => ({ category, basis: basis(common, rows.map((row) => {
      const tests = byId.get(row.component.id)?.data.securityTests ?? [];
      return [row.component.id, row.requirementId, row.status, row.tests.map(({ id }) => testBasis(tests.find((test) => test.id === id), runs)).sort()];
    }).sort()) }));
    return [{ scopeType: 'zone', scopeId: zone.id, label: zone.label, suggestedTarget: zone.targets.at(-1) ?? null, rows }];
  });
  const conduits: IecLevelBasisScope[] = conduitContexts(nodes, edges).map((context) => {
    const result = conduitControlResults(context, runs);
    const endpoints = [context.edge.source, context.edge.target].map((id) => {
      const node = byId.get(id);
      return node && nodeBasis(node);
    });
    const common = [context.basis, connectionBasis(context.edge), endpoints, context.assessment?.target, context.assessment?.basis];
    return { scopeType: 'conduit', scopeId: context.edge.id,
      label: [context.endpoints.join(' → '), typeof context.edge.label === 'string' ? context.edge.label : ''].filter(Boolean).join(' · '),
      suggestedTarget: iecLevels.find((level) => level === result.target) ?? null,
      rows: result.groups.map(({ category, rows }) => ({ category, basis: basis(common, rows.map(({ requirement, control, status, evidence }) => [
        requirement.id, status, control?.kind === 'excluded' ? control.reason : evidence?.componentId, testBasis(evidence?.test, runs),
      ])) })),
    };
  });
  return [...zones, ...conduits];
}


export async function freezeIecSecurityLevels(
  tx: Prisma.TransactionClient,
  projectId: string,
  versionId: string,
  nextVersionId: string,
  diagrams: { id: string; nodes: unknown; edges: unknown }[],
  runs: CiLatest[],
) {
  const records = await tx.iecLevelAssessment.findMany({ where: { projectId, versionId } });
  if (!records.length) return;
  const diagramIds = new Set(records.map(({ diagramId }) => diagramId));
  const bases = new Map(diagrams.filter(({ id }) => diagramIds.has(id)).map(({ id, nodes, edges }) => [id, new Map(
    (Array.isArray(nodes) && Array.isArray(edges) ? iecLevelBasisScopes(nodes as DiagramNode[], edges as DiagramEdge[], runs) : [])
      .flatMap((scope) => scope.rows.map((row) => [iecLevelKey({ ...scope, category: row.category }), row.basis])),
  )]));
  const current: string[] = [];
  const stale: string[] = [];
  const carried = records.flatMap(({ id, staleAtFreeze: _staleAtFreeze, ...record }) => {
    const captured = bases.get(record.diagramId)?.get(iecLevelKey(record));
    (captured === record.basis ? current : stale).push(id);
    return captured ? [{ ...record, versionId: nextVersionId }] : [];
  });
  if (current.length) await tx.iecLevelAssessment.updateMany({ where: { id: { in: current } }, data: { staleAtFreeze: false } });
  if (stale.length) await tx.iecLevelAssessment.updateMany({ where: { id: { in: stale } }, data: { staleAtFreeze: true } });
  if (carried.length) await tx.iecLevelAssessment.createMany({ data: carried });
}
