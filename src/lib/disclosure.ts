export const DISCLOSURE_EVENTS = ['escalation', 'reportable', 'notReportable', 'reporterUpdate', 'customerUpdate', 'advisory', 'close', 'reopen'] as const;
export type DisclosureEventKind = 'intake' | (typeof DISCLOSURE_EVENTS)[number];

export const DISCLOSURE_LIMITS = { title: 200, reporter: 320, summary: 4000, affectedVersions: 500, note: 4000, lessons: 4000 };
const CLOCK_SKEW_MS = 5 * 60_000;
const MIN_YEAR = 1970;
const MAX_YEAR = 2100;

function readText(value: unknown, limit: number) {
  if (typeof value !== 'string' || value.includes('\0')) return null;
  const text = value.trim();
  return text.length <= limit ? text : null;
}

function readDate(value: unknown) {
  if (typeof value !== 'string' || !value) return null;
  const date = new Date(value);
  const time = date.getTime();
  if (!Number.isFinite(time)) return null;
  const year = date.getUTCFullYear();
  return year >= MIN_YEAR && year <= MAX_YEAR ? date : null;
}

export function sanitizeDisclosure(raw: unknown, now = new Date()) {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const title = readText(r.title, DISCLOSURE_LIMITS.title);
  const summary = readText(r.summary, DISCLOSURE_LIMITS.summary);
  const reporter = readText(r.reporter, DISCLOSURE_LIMITS.reporter);
  const affectedVersions = readText(r.affectedVersions, DISCLOSURE_LIMITS.affectedVersions);
  const ownerId = readText(r.ownerId, 128);
  const receivedAt = readDate(r.receivedAt);
  const hasDueAt = r.dueAt !== '' && r.dueAt !== null && r.dueAt !== undefined;
  const dueAt = hasDueAt ? readDate(r.dueAt) : null;
  if (!title || !summary || reporter === null || affectedVersions === null || ownerId === null
    || !receivedAt || receivedAt.getTime() > now.getTime() + CLOCK_SKEW_MS || (hasDueAt && !dueAt)) return null;
  return { title, summary, reporter, affectedVersions, ownerId: ownerId || null, receivedAt, dueAt };
}

export function sanitizeDisclosureEvent(raw: unknown) {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const kind = DISCLOSURE_EVENTS.find((kind) => kind === r.kind);
  const note = readText(r.note, DISCLOSURE_LIMITS.note);
  const lessons = kind === 'close' ? (r.lessons === undefined || r.lessons === null ? '' : readText(r.lessons, DISCLOSURE_LIMITS.lessons)) : '';
  if (!kind || !note || lessons === null) return null;
  return { kind, note, lessons: lessons || null };
}
