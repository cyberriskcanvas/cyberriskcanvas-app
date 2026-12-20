import { effectiveTestStatus, type CiLatest } from '@/lib/ciTestStatus';
import type { DiagramNode, SecurityTestStatus } from '@/types';

export type RequirementTestLink = { diagramId: string; componentId: string; testId: string };
export type RequirementTest = RequirementTestLink & {
  diagramName: string;
  componentLabel: string;
  title: string;
  status: SecurityTestStatus | 'unknown';
};
export type RequirementEvidence = { id: string; name: string; diagramName: string; available: boolean };
export type RequirementVerificationData = { tests: RequirementTest[]; evidence: RequirementEvidence[] };
export type RequirementVerificationEntry = { key: string; label: string; status?: RequirementTest['status'] | 'missing' };
type VerificationLinks = { testLinks?: readonly RequirementTestLink[]; evidenceIds?: readonly string[] };

export const requirementTestKey = ({ diagramId, componentId, testId }: RequirementTestLink) =>
  JSON.stringify([diagramId, componentId, testId]);

export function requirementVerificationIndex({ tests, evidence }: RequirementVerificationData) {
  return {
    tests: new Map(tests.map((test) => [requirementTestKey(test), test])),
    evidence: new Map(evidence.map((file) => [file.id, file])),
  };
}

export function requirementVerificationLinks(
  links: VerificationLinks, index: ReturnType<typeof requirementVerificationIndex>,
): { tests: RequirementVerificationEntry[]; evidence: RequirementVerificationEntry[] } {
  return {
    tests: (parseRequirementTestLinks(links.testLinks ?? []) ?? []).map((link) => {
      const key = requirementTestKey(link);
      const test = index.tests.get(key);
      return {
        key,
        label: test ? `${test.diagramName} · ${test.componentLabel} · ${test.title}` : link.testId,
        status: test?.status ?? 'missing' as const,
      };
    }),
    evidence: [...new Set(links.evidenceIds)].sort().map((id) => {
      const file = index.evidence.get(id);
      return { key: id, label: file ? `${file.name} · ${file.diagramName}` : id, status: file?.available ? undefined : 'missing' as const };
    }),
  };
}

export function requirementVerificationField(name: string) {
  if (name.startsWith('requirementTest:')) return 'linkedTests';
  if (name.startsWith('requirementEvidence:')) return 'linkedEvidence';
  return undefined;
}

export function parseRequirementTestLinks(value: unknown): RequirementTestLink[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  const links = new Map<string, RequirementTestLink>();
  const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200;
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null;
    const { diagramId, componentId, testId } = entry;
    if (!validId(diagramId) || !validId(componentId) || !validId(testId)) return null;
    const link = { diagramId, componentId, testId };
    links.set(requirementTestKey(link), link);
  }
  return [...links.values()].sort((a, b) => requirementTestKey(a).localeCompare(requirementTestKey(b)));
}

export function collectRequirementTests(
  diagrams: readonly { id: string; name: string; nodes: unknown }[], ci: CiLatest[] | null,
): RequirementTest[] {
  return diagrams.flatMap((diagram) => {
    if (!Array.isArray(diagram.nodes)) return [];
    return (diagram.nodes as DiagramNode[]).flatMap((node) => {
      if (node.type === 'boundary' || node.type === 'note') return [];
      return (node.data.securityTests ?? []).map((test) => ({
        diagramId: diagram.id, diagramName: diagram.name, componentId: node.id, componentLabel: node.data.label,
        testId: test.id, title: test.title,
        status: ci === null && test.ciSource ? 'unknown' as const : effectiveTestStatus(test, ci ?? []),
      }));
    });
  });
}
