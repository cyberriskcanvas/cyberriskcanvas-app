import { describe, expect, it } from 'vitest';
import { isMeasureCommentId, measureCommentMaxLength, measureCommentMentionLimit, parseMeasureComment } from '../measureDiscussion';
import { measureWorklistHref } from '../measurePlanning';

const commentId = '924e5d96-d5f0-40fe-adfd-813ddbd90778';

describe('measure discussion', () => {
  it('preserves plain text and resolves only explicitly selected, distinct accounts', () => {
    expect(parseMeasureComment('  @Alex\nPlease check <this>.  ', ['alex-1', 'alex-1', 'alex-2'])).toEqual({
      body: '@Alex\nPlease check <this>.', mentionIds: ['alex-1', 'alex-2'],
    });
    expect(parseMeasureComment('@Alex', [])?.mentionIds).toEqual([]);
  });

  it('rejects empty or oversized content and invalid mention payloads', () => {
    expect(parseMeasureComment(' \n ', [])).toBeNull();
    expect(parseMeasureComment('text\0', [])).toBeNull();
    expect(parseMeasureComment('a'.repeat(measureCommentMaxLength + 1), [])).toBeNull();
    expect(parseMeasureComment('text', ['user', null])).toBeNull();
    expect(parseMeasureComment('text', Array.from({ length: measureCommentMentionLimit + 1 }, (_, index) => String(index)))).toBeNull();
  });

  it('accepts a browser-generated comment key and preserves the exact archived target in its link', () => {
    expect(isMeasureCommentId(commentId)).toBe(true);
    expect(isMeasureCommentId(commentId + '\n')).toBe(false);
    const url = new URL(measureWorklistHref({ diagramId: 'original', componentId: 'c1', measureId: 'm1' }, {
      dashboardDiagramId: 'live', versionId: 'release-1', commentId,
    }), 'https://example.test');
    expect(url.pathname).toBe('/diagram/live/dashboard');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tab: 'measures', measureDiagram: 'original', component: 'c1', measure: 'm1', version: 'release-1', discussion: commentId,
    });
  });
});
