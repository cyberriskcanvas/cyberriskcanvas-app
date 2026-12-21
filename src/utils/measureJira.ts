import { readMeasureTarget, type MeasureTarget } from './measurePlanning';

export type MeasureJiraTarget = MeasureTarget & { projectId: string; versionId: string };
export type MeasureJiraLink = { issueKey: string; issueStatus: string; href: string; syncedAt: string; revision: string };

const projectPattern = /^[A-Z][A-Z0-9_]{1,39}$/;
const issuePattern = /^[A-Z][A-Z0-9_]{1,39}-[1-9][0-9]{0,17}$/;

export function readMeasureJiraTarget(value: MeasureJiraTarget): MeasureJiraTarget | null {
  if (!value) return null;
  const { projectId, versionId, diagramId, componentId, measureId } = value;
  const measure = readMeasureTarget(diagramId, componentId, measureId);
  if (!measure || ![projectId, versionId, diagramId, componentId, measureId].every((id) =>
    typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('\0'))) return null;
  return { ...measure, projectId, versionId };
}

export function jiraCloudOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && /^[a-z0-9][a-z0-9-]*\.atlassian\.net$/.test(url.hostname) &&
      !url.port && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch {
    return null;
  }
  return null;
}

export function jiraMappedProject(mapping: string | undefined, projectId: string) {
  if (!mapping) return null;
  try {
    const entries: unknown = JSON.parse(mapping);
    if (entries && typeof entries === 'object' && !Array.isArray(entries) && Object.hasOwn(entries, projectId)) {
      const project = (entries as Record<string, unknown>)[projectId];
      if (typeof project === 'string' && project === project.trim() && projectPattern.test(project)) return project;
    }
  } catch {
    return null;
  }
  return null;
}

export function jiraIssueKey(value: unknown, project?: string) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toUpperCase();
  return issuePattern.test(key) && (!project || key.startsWith(project + '-')) ? key : null;
}

export function readJiraIssue(value: unknown, project: string) {
  if (!value || typeof value !== 'object') return null;
  const issue = value as { key?: unknown; fields?: { project?: { key?: unknown }; status?: { name?: unknown } } };
  const issueKey = jiraIssueKey(issue.key, project);
  const status = issue.fields?.status?.name;
  if (!issueKey || issue.fields?.project?.key !== project || typeof status !== 'string' || !status.trim() || status.length > 200) return null;
  return { issueKey, issueStatus: status.trim() };
}

export function jiraIssueHref(origin: string, key: string) {
  const tenant = jiraCloudOrigin(origin);
  const issue = jiraIssueKey(key);
  return tenant && issue ? `${tenant}/browse/${issue}` : null;
}
