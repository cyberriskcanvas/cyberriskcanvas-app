export const maxRecordIdLength = 200;

export function isRecordId(value: unknown, { nonBlank = false } = {}): value is string {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxRecordIdLength &&
    !value.includes('\0') &&
    (!nonBlank || value.trim().length > 0);
}

export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function parseHttpUrl(value: unknown, maxLength = 2048): string | null {
  if (typeof value !== 'string' || value.length > maxLength) return null;
  const raw = value.trim();
  if (!/^https?:\/\//i.test(raw) || raw.includes('\\') ||
      [...raw].some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return null;
  try {
    const url = new URL(raw);
    if ((url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.username && !url.password && url.href.length <= maxLength) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseTimestampCursor(cursor: unknown): { id: string; date: Date } | null {
  if (!cursor || typeof cursor !== 'object') return null;
  const { id, createdAt } = cursor as Record<string, unknown>;
  if (!isRecordId(id) || typeof createdAt !== 'string' || createdAt.length !== 24) return null;
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== createdAt) return null;
  return { id, date };
}
