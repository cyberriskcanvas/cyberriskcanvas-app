import { effectiveTestStatus, type CiLatest } from '@/lib/ciTestStatus';
import type { DiagramEdge, DiagramNode, Risk, SecurityTestStatus } from '@/types';
import { readMeasureTarget, type MeasureTarget } from './measurePlanning';
import type { RiskTarget } from './riskAssessment';
import { readRiskPlanning } from './riskPlanning';
import { riskTreatmentIndex, riskTreatmentLinks, type RiskTreatmentLink } from './riskTreatment';
import { getMeasureVerification } from './measureVerification';
import { zonesOf } from './modelCheck';
import { requirementCode, type ProductSecurityRequirement } from './productSecurityRequirements';
import {
  collectRequirementTests, requirementVerificationField, requirementVerificationIndex, requirementVerificationLinks,
  type RequirementEvidence, type RequirementVerificationEntry,
} from './requirementVerification';
import { formatSbomDeploymentKey } from './sbomArchitecture';

export const changeCategories = ['components', 'connections', 'threats', 'risks', 'measures', 'tests', 'requirements', 'sbom'] as const;
export type ChangeCategory = (typeof changeCategories)[number];
export const changeKinds = ['added', 'removed', 'modified'] as const;
export type ChangeKind = (typeof changeKinds)[number];
export type ReviewReason = 'environment' | 'connections' | 'assessment';

export interface VersionDiagram {
  id: string;
  name: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

type Package = { name: string; version: string | null; purl: string | null; licenses: string[]; direct: boolean | null };
export interface VersionSide {
  /** null means the historical version has no stored architecture snapshot. */
  diagrams: VersionDiagram[] | null;
  /** null means CI results were not saved at release. An empty array records that there were no runs. */
  ciLatest: CiLatest[] | null;
  requirements: ProductSecurityRequirement[];
  requirementEvidence?: RequirementEvidence[];
  sboms: { part: string; components: Package[] }[];
}

interface Entity {
  id: string;
  label: string;
  location?: string;
  measure?: MeasureTarget;
  fields: Record<string, unknown>;
}

export interface VersionChange {
  id: string;
  category: ChangeCategory;
  kind: ChangeKind;
  label: string;
  location?: string;
  measure?: MeasureTarget;
  fields: {
    name: string; before: string; after: string; truncated?: true;
    beforeLinkStatus?: RequirementVerificationEntry['status']; afterLinkStatus?: RequirementVerificationEntry['status'];
  }[];
}

type ReviewCandidate = {
  id: string;
  label: string;
  location: string;
  target: RiskTarget | null;
  existingDecision: boolean;
  context: unknown;
  connections: unknown;
  assessment: unknown;
};

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, entry]) => entry !== undefined).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

const same = (left: unknown, right: unknown) => stable(left) === stable(right);
const key = (...parts: string[]) => JSON.stringify(parts);
const sortedIds = (ids?: string[]) => [...new Set(ids ?? [])].sort();
const unavailableResult = Symbol('unavailable test result');

function display(value: unknown, distinguishOwner = false): string {
  if (value === undefined || value === null || value === '' || value === unavailableResult) return '';
  if (typeof value === 'object' && 'ownerUserId' in value && 'ownerName' in value &&
      typeof value.ownerUserId === 'string' && typeof value.ownerName === 'string') {
    if (!value.ownerName) return value.ownerUserId;
    return distinguishOwner ? `${value.ownerName} (${value.ownerUserId})` : value.ownerName;
  }
  return typeof value === 'object' ? stable(value) : String(value);
}

export function riskTreatmentField(name: string) {
  if (name.startsWith('riskAsset:')) return 'linkedAsset';
  if (name.startsWith('riskMeasure:')) return 'linkedMeasure';
}

function fieldLink(name: string, value: unknown): Omit<RequirementVerificationEntry, 'key'> | undefined {
  if (value === undefined) return;
  if (requirementVerificationField(name)) return value as RequirementVerificationEntry;
  if (riskTreatmentField(name)) {
    const { id, label } = value as RiskTreatmentLink;
    return label === undefined ? { label: id, status: 'missing' } : { label };
  }
}

function changeField(name: string, previous: unknown, current: unknown): VersionChange['fields'][number] {
  const distinguishOwner = name === 'owner' && display(previous) === display(current);
  const previousLink = fieldLink(name, previous);
  const currentLink = fieldLink(name, current);
  const before = previousLink?.label ?? display(previous, distinguishOwner);
  const after = currentLink?.label ?? display(current, distinguishOwner);
  const status = {
    ...(previousLink?.status && { beforeLinkStatus: previousLink.status }),
    ...(currentLink?.status && { afterLinkStatus: currentLink.status }),
  };
  const preview = (value: string) => value.length > 240 ? `${value.slice(0, 237)}…` : value;
  return before.length > 240 || after.length > 240
    ? { name, before: preview(before), after: preview(after), truncated: true, ...status }
    : { name, before, after, ...status };
}

function compareEntities(category: ChangeCategory, before: Entity[], after: Entity[]): VersionChange[] {
  const left = new Map(before.map((entity) => [entity.id, entity]));
  const right = new Map(after.map((entity) => [entity.id, entity]));
  const changes: VersionChange[] = [];
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const old = left.get(id);
    const current = right.get(id);
    const visible = current ?? old;
    if (!visible) continue;
    const base = { id, category, label: visible.label, location: visible.location, ...(visible.measure && { measure: visible.measure }) };
    if (!old || !current) {
      const fields = Object.keys(visible.fields).map((name) => changeField(name, old?.fields[name], current?.fields[name]))
        .filter(({ before, after }) => before || after);
      changes.push({ ...base, kind: current ? 'added' : 'removed', fields });
      continue;
    }
    const fields = [...new Set([...Object.keys(old.fields), ...Object.keys(current.fields)])]
      .filter((name) => {
        const left = old.fields[name];
        const right = current.fields[name];
        return left !== unavailableResult && right !== unavailableResult && !same(left, right);
      })
      .map((name) => changeField(name, old.fields[name], current.fields[name]));
    if (fields.length) changes.push({ ...base, kind: 'modified', fields });
  }
  return changes.sort((a, b) => a.label.localeCompare(b.label) || (a.location ?? '').localeCompare(b.location ?? '') || a.id.localeCompare(b.id));
}

function riskRating(risk?: Pick<Risk, 'likelihood' | 'impact'>): string | undefined {
  return risk ? `${risk.likelihood} × ${risk.impact} = ${risk.likelihood * risk.impact}` : undefined;
}

function connectionFields(edge: DiagramEdge) {
  return {
    source: edge.source, target: edge.target, label: edge.label,
    protocol: edge.data?.protocol, port: edge.data?.port, encrypted: edge.data?.encrypted,
    description: edge.data?.description,
  };
}

function protectionProfile(node?: DiagramNode) {
  const profile = node?.data.zoneProfile;
  return profile && { ...profile, assumptions: sortedIds(profile.assumptions) };
}

function diagramEntities(diagrams: VersionDiagram[], ciLatest: VersionSide['ciLatest'], requirements: ProductSecurityRequirement[]) {
  const components: Entity[] = [];
  const connections: Entity[] = [];
  const threats: Entity[] = [];
  const risks: Entity[] = [];
  const measures: Entity[] = [];
  const tests: Entity[] = [];
  const review: ReviewCandidate[] = [];
  let missingCi = false;
  const requirementCodes = new Map(requirements.map(({ id, number }) => [id, requirementCode(number)]));

  for (const diagram of diagrams) {
    const nodes = diagram.nodes.filter((node) => node.type !== 'note');
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const zones = zonesOf(nodes);
    const linksByNode = new Map<string, { id: string; context: unknown }[]>();
    for (const edge of diagram.edges) {
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (!source || !target) continue;
      const fields = connectionFields(edge);
      const { source: sourceId, target: targetId, protocol, port, encrypted } = fields;
      const linkContext = { sourceId, targetId, protocol, port, encrypted, sourceZone: zones.get(sourceId), targetZone: zones.get(targetId) };
      for (const nodeId of new Set([edge.source, edge.target])) {
        const links = linksByNode.get(nodeId) ?? [];
        links.push({ id: edge.id, context: linkContext });
        linksByNode.set(nodeId, links);
      }
      connections.push({
        id: key(diagram.id, edge.id), label: `${source.data.label} → ${target.data.label}`, location: diagram.name,
        fields: {
          ...fields,
          source: { id: source.id, name: source.data.label },
          target: { id: target.id, name: target.data.label },
        },
      });
    }
    for (const node of nodes) {
      const { data } = node;
      const zoneId = zones.get(node.id);
      const zone = zoneId ? byId.get(zoneId) : undefined;
      const location = `${diagram.name} · ${data.label}`;
      const context = {
        zone: zoneId ?? null, protection: protectionProfile(zone),
        exposure: data.exposure, authentication: data.authentication, scope: data.scope, personalData: data.personalData,
        version: data.version, artifactHash: data.deployableHashSha512,
      };
      components.push({
        id: key(diagram.id, node.id), label: data.label, location: diagram.name,
        fields: {
          ...context, zone: zone ? { id: zone.id, name: zone.data.label } : null,
          label: data.label, kind: node.type, componentType: data.componentType ?? data.boundaryType,
          description: data.description, securityLevel: data.securityLevel,
          sbomLinks: sortedIds(data.sbomComponentKeys).map(formatSbomDeploymentKey),
          protection: protectionProfile(node) ?? context.protection,
        },
      });
      const confirmed = (data.threats ?? []).filter((threat) => !threat.draft);
      const threatNames = new Map(confirmed.map((threat) => [threat.id, threat.name]));
      for (const threat of confirmed) {
        const { id, name, stride, description, cweId } = threat;
        threats.push({ id: key(diagram.id, node.id, id), label: name, location, fields: { label: name, stride, description, cweId } });
      }
      const treatmentIndex = riskTreatmentIndex(data);
      for (const risk of data.risks ?? []) {
        const id = key(diagram.id, node.id, risk.id);
        const label = threatNames.get(risk.threatId) ?? risk.id;
        const { ownerUserId, acceptanceExpiresOn, reviewDueOn } = readRiskPlanning(risk);
        const links = riskTreatmentLinks(risk, treatmentIndex);
        const linkFields = Object.fromEntries([
          ...links.assets.map((link) => [`riskAsset:${link.id}`, link]),
          ...links.measures.map((link) => [`riskMeasure:${link.id}`, link]),
        ]);
        const fields = {
          initialRating: riskRating(risk), targetRating: riskRating(risk.targetRisk), targetRationale: risk.targetRisk?.rationale || undefined,
          residualRating: riskRating(risk.residualRisk),
          residualRationale: risk.residualRisk?.rationale, status: risk.status, mitigation: risk.mitigation,
          acceptance: risk.acceptanceReason, acceptedBy: risk.acceptedBy, protectionAcceptance: risk.acceptedByProfile,
          owner: risk.owner || ownerUserId,
          acceptanceExpiresOn, reviewDueOn,
          requirements: sortedIds(risk.securityRequirementIds).map((id) => requirementCodes.get(id) ?? id).join(', ') || undefined,
          threat: risk.threatId, bsiEnvironment: risk.bsiEnvironment,
          ...linkFields,
        };
        risks.push({ id, label, location, fields });
        review.push({
          id, label, location, context,
          target: node.type === 'boundary' ? null : { diagramId: diagram.id, componentId: node.id, riskId: risk.id },
          existingDecision: !!(risk.acceptedBy || risk.acceptedByProfile || risk.residualRisk),
          connections: (linksByNode.get(node.id) ?? []).sort((a, b) => a.id.localeCompare(b.id)),
          assessment: [fields.initialRating, fields.residualRating, fields.threat, fields.bsiEnvironment],
        });
      }
      const measuresOnNode = data.measures ?? [];
      const testsOnNode = data.securityTests ?? [];
      // The release snapshot guarantees CI outcomes for tests linked to measures.
      const linkedTestIds = new Set(node.type === 'boundary' ? [] : measuresOnNode.flatMap((measure) => measure.securityTestIds ?? []));
      for (const measure of measuresOnNode) {
        const verification = node.type === 'boundary' ? undefined : getMeasureVerification(measure, testsOnNode, ciLatest).status;
        const target = node.type === 'boundary' ? null : readMeasureTarget(diagram.id, node.id, measure.id);
        measures.push({
          id: key(diagram.id, node.id, measure.id), label: measure.title, location,
          measure: target ?? undefined,
          fields: {
            label: measure.title, description: measure.description, status: measure.riskAccepted ? 'risk-accepted' : measure.status,
            owner: measure.owner, dueDate: measure.dueDate, verification: verification === 'unknown' ? unavailableResult : verification,
            risk: measure.riskId, tests: sortedIds(measure.securityTestIds), requirements: sortedIds(measure.securityRequirementIds),
            evidence: {
              link: measure.evidenceLink,
              files: [...(measure.evidenceFiles ?? [])].sort((a, b) => a.id.localeCompare(b.id)),
            },
            acceptance: measure.acceptanceReason, acceptedBy: measure.acceptedBy,
          },
        });
      }
      for (const test of testsOnNode) {
        let status: SecurityTestStatus | typeof unavailableResult = test.status;
        if (test.ciSource) {
          const linked = linkedTestIds.has(test.id);
          missingCi ||= linked && ciLatest === null;
          status = linked && ciLatest !== null ? effectiveTestStatus(test, ciLatest) : unavailableResult;
        }
        tests.push({
          id: key(diagram.id, node.id, test.id), label: test.title, location,
          fields: {
            label: test.title, status, ciSource: test.ciSource,
            steps: test.testSteps, precondition: test.precondition, expectedResult: test.expectedResult,
          },
        });
      }
    }
  }
  return { components, connections, threats, risks, measures, tests, review, missingCi };
}

function requirementEntities(side: VersionSide): Entity[] {
  const tests = side.requirements.some(({ testLinks }) => testLinks?.length)
    ? collectRequirementTests(side.diagrams ?? [], side.ciLatest) : [];
  const index = requirementVerificationIndex({ tests, evidence: side.requirementEvidence ?? [] });
  return side.requirements.map((requirement) => {
    const {
      id, number, title, rationale, acceptanceCriteria, references, archived, owner, ownerUserId, verificationMethod, implementationStatus,
    } = requirement;
    const links = requirementVerificationLinks(requirement, index);
    const verification = Object.fromEntries([
      ...links.tests.map((test) => [`requirementTest:${test.key}`, test]),
      ...links.evidence.map((file) => [`requirementEvidence:${file.key}`, file]),
    ]);
    return {
      id, label: `${requirementCode(number)} · ${title}`,
      fields: {
        label: title, rationale, acceptanceCriteria, references, archived,
        owner: ownerUserId ? { ownerUserId, ownerName: owner } : undefined,
        verificationMethod: verificationMethod || undefined,
        implementationStatus,
        ...verification,
      },
    };
  });
}

/** Match package families within a part. Versions of one package may coexist. */
function sbomEntities(sboms: VersionSide['sboms'], comparableParts: Set<string>): Entity[] {
  const entries = new Map<string, { name: string; part: string; versions: Set<string>; licenses: Set<string>; direct: Set<string> }>();
  for (const { part, components } of sboms) {
    if (!comparableParts.has(part)) continue;
    for (const component of components) {
      const parsed = component.purl?.match(/^([^?#]+)(.*)$/);
      const purlVersion = parsed?.[1].match(/@([^/]+)$/)?.[1];
      const family = parsed ? parsed[1].replace(/@[^/]+$/, '') + parsed[2] : component.name;
      const id = key(part, parsed ? 'purl' : 'name', family);
      const entry = entries.get(id) ?? { name: component.name, part, versions: new Set<string>(), licenses: new Set<string>(), direct: new Set<string>() };
      entry.versions.add(component.version || purlVersion || '—');
      component.licenses.forEach((license) => entry.licenses.add(license));
      entry.direct.add(component.direct === null ? '?' : String(component.direct));
      entries.set(id, entry);
    }
  }
  return [...entries].map(([id, entry]) => ({
    id, label: entry.name, location: entry.part,
    fields: { versions: [...entry.versions].sort().join(', '), licenses: [...entry.licenses].sort().join(', '), direct: [...entry.direct].sort().join(', ') },
  }));
}

export function compareVersionSnapshots(before: VersionSide, after: VersionSide) {
  const changes = compareEntities('requirements', requirementEntities(before), requirementEntities(after));
  const review: (Pick<ReviewCandidate, 'id' | 'label' | 'location' | 'target'> & { reasons: ReviewReason[] })[] = [];
  const missingCi = { base: false, target: false };
  if (before.diagrams && after.diagrams) {
    const old = diagramEntities(before.diagrams, before.ciLatest, before.requirements);
    const current = diagramEntities(after.diagrams, after.ciLatest, after.requirements);
    missingCi.base = old.missingCi;
    missingCi.target = current.missingCi;
    for (const category of ['components', 'connections', 'threats', 'risks', 'measures', 'tests'] as const) {
      changes.push(...compareEntities(category, old[category], current[category]));
    }
    const previous = new Map(old.review.map((item) => [item.id, item]));
    for (const { id, label, location, target, context, connections, assessment } of current.review) {
      const prior = previous.get(id);
      if (!prior?.existingDecision) continue;
      const reasons: ReviewReason[] = [];
      if (!same(prior.context, context)) reasons.push('environment');
      if (!same(prior.connections, connections)) reasons.push('connections');
      if (!same(prior.assessment, assessment)) reasons.push('assessment');
      if (reasons.length) review.push({ id, label, location, target, reasons });
    }
  }
  const baseParts = new Set(before.sboms.map((sbom) => sbom.part));
  const targetParts = new Set(after.sboms.map((sbom) => sbom.part));
  const common = new Set([...baseParts].filter((part) => targetParts.has(part)));
  changes.push(...compareEntities('sbom', sbomEntities(before.sboms, common), sbomEntities(after.sboms, common)));

  return {
    changes, review, missingCi,
    missingArchitecture: before.diagrams === null || after.diagrams === null,
    sbomBaseOnly: [...baseParts].filter((part) => !targetParts.has(part)).sort(),
    sbomTargetOnly: [...targetParts].filter((part) => !baseParts.has(part)).sort(),
    sbomCompared: common.size > 0,
  };
}

export type VersionComparison = ReturnType<typeof compareVersionSnapshots>;
