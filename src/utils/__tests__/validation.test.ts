import { describe, expect, it } from 'vitest';
import { isRecordId, isSha256Hex, parseHttpUrl, parseTimestampCursor } from '../validation';

describe('validation helpers', () => {
  it('validates bounded record IDs and rejects null bytes and blank values when required', () => {
    expect(isRecordId('abc-123')).toBe(true);
    expect(isRecordId(' ')).toBe(true);
    expect(isRecordId(' ', { nonBlank: true })).toBe(false);
    expect(isRecordId('')).toBe(false);
    expect(isRecordId('a'.repeat(201))).toBe(false);
    expect(isRecordId('abc\0def')).toBe(false);
    expect(isRecordId(123)).toBe(false);
  });

  it('validates 64-char lowercase SHA-256 hex strings', () => {
    expect(isSha256Hex('a'.repeat(64))).toBe(true);
    expect(isSha256Hex('A'.repeat(64))).toBe(false);
    expect(isSha256Hex('a'.repeat(63))).toBe(false);
    expect(isSha256Hex('g'.repeat(64))).toBe(false);
  });

  it('sanitizes http/https URLs and rejects credentials, control chars, and backslashes', () => {
    expect(parseHttpUrl(' https://example.com/evidence ')).toBe('https://example.com/evidence');
    expect(parseHttpUrl('http://example.com/a')).toBe('http://example.com/a');
    expect(parseHttpUrl('javascript:alert(1)')).toBeNull();
    expect(parseHttpUrl('https://user:pass@example.com/')).toBeNull();
    expect(parseHttpUrl('https://example.com/a\\b')).toBeNull();
    expect(parseHttpUrl('https://example.com/a b')).toBeNull();
    expect(parseHttpUrl('https://example.com/' + 'a'.repeat(100), 50)).toBeNull();
  });

  it('parses canonical 24-char ISO timestamp cursors', () => {
    const parsed = parseTimestampCursor({ id: 'c1', createdAt: '2026-12-26T10:00:00.000Z' });
    expect(parsed?.id).toBe('c1');
    expect(parsed?.date.toISOString()).toBe('2026-12-26T10:00:00.000Z');
    expect(parseTimestampCursor({ id: 'c1', createdAt: '2026-12-26' })).toBeNull();
    expect(parseTimestampCursor({ id: '', createdAt: '2026-12-26T10:00:00.000Z' })).toBeNull();
  });
});
