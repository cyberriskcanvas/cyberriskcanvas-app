import { isOffline } from './networkMode';
import type { Prisma } from '@/generated/prisma/client';
import { jiraCloudOrigin, jiraIssueHref, jiraMappedProject, readJiraIssue, type MeasureJiraLink } from '@/utils/measureJira';

export const jiraLinkSelect = { jiraOrigin: true, issueKey: true, issueStatus: true, syncedAt: true, revision: true } satisfies Prisma.MeasureJiraLinkSelect;

export function jiraConfig(projectId: string) {
  if (isOffline()) return null;
  const origin = jiraCloudOrigin(process.env.JIRA_CLOUD_URL);
  const project = jiraMappedProject(process.env.JIRA_PROJECT_MAP, projectId);
  const email = process.env.JIRA_EMAIL?.trim();
  const token = process.env.JIRA_API_TOKEN?.trim();
  return origin && project && email && token ? { origin, project, email, token } : null;
}

export function presentJiraLink(record: Prisma.MeasureJiraLinkGetPayload<{ select: typeof jiraLinkSelect }> | null | undefined): MeasureJiraLink | null {
  if (!record) return null;
  const { jiraOrigin, issueKey, issueStatus, syncedAt, revision } = record;
  const href = jiraIssueHref(jiraOrigin, issueKey);
  return href ? { issueKey, issueStatus, href, syncedAt: syncedAt.toISOString(), revision } : null;
}

export async function fetchJiraIssue(config: NonNullable<ReturnType<typeof jiraConfig>>, issueKey: string) {
  try {
    const endpoint = new URL(`/rest/api/3/issue/${encodeURIComponent(issueKey)}`, config.origin);
    endpoint.searchParams.set('fields', 'project,status');
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json', Authorization: 'Basic ' + Buffer.from(`${config.email}:${config.token}`).toString('base64') },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) return { status: 'not-found' } as const;
    if (response.status === 401 || response.status === 403) return { status: 'jira-access' } as const;
    if (response.status === 429) return { status: 'rate-limited' } as const;
    if (!response.ok) return { status: 'jira-unavailable' } as const;
    const issue = readJiraIssue(await response.json(), config.project);
    return issue ? { status: 'found', issue } as const : { status: 'not-found' } as const;
  } catch {
    return { status: 'jira-unavailable' } as const;
  }
}
