import { describe, expect, it } from 'vitest';
import { jiraCloudOrigin, jiraIssueHref, jiraIssueKey, jiraMappedProject, readJiraIssue } from '../measureJira';

describe('Jira measure links', () => {
  it('only accepts a Jira Cloud origin and builds canonical issue links', () => {
    expect(jiraCloudOrigin('https://team.atlassian.net/')).toBe('https://team.atlassian.net');
    for (const url of ['http://team.atlassian.net', 'https://atlassian.net', 'https://team.atlassian.net.example.test',
      'https://team.atlassian.net:8443', 'https://user@team.atlassian.net', 'https://team.atlassian.net/other']) {
      expect(jiraCloudOrigin(url)).toBeNull();
    }
    expect(jiraIssueHref('https://team.atlassian.net', 'eng-42')).toBe('https://team.atlassian.net/browse/ENG-42');
  });

  it('limits issue keys and provider responses to the mapped Jira project', () => {
    expect(jiraMappedProject('{"product":"ENG"}', 'product')).toBe('ENG');
    expect(jiraMappedProject('{"product":"ENG"}', 'toString')).toBeNull();
    expect(jiraMappedProject('{', 'product')).toBeNull();
    expect(jiraIssueKey(' eng-42 ', 'ENG')).toBe('ENG-42');
    expect(jiraIssueKey('ENGINEERING-42', 'ENG')).toBeNull();
    expect(jiraIssueKey('ENG-42/other', 'ENG')).toBeNull();
    expect(readJiraIssue({ key: 'ENG-42', fields: { project: { key: 'OPS' }, status: { name: 'Done' } } }, 'ENG')).toBeNull();
    expect(readJiraIssue({ key: 'ENG-42', fields: { project: { key: 'ENG' }, status: { name: 'Done' } } }, 'ENG'))
      .toEqual({ issueKey: 'ENG-42', issueStatus: 'Done' });
  });
});
