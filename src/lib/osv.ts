import { prisma } from './db';
import { readBoundedJson } from './http';
import { readLocalAdvisories } from './localAdvisories';
import { advisoryEndpoint, isOffline } from './networkMode';
import { assessSeverity, cvssV3Vector, deduplicateVulns, type OsvVuln } from './cvss';
export { isAnalysable } from './sbomParse';

// Matches components against OSV.dev and keeps the advisories in the `vulnerabilities` table, so a restart
// or a second instance does not load them again. Matches are global: they depend on the component only.

const OSV = 'https://api.osv.dev/v1';
const BATCH = 50;
const DETAIL_CONCURRENCY = 20;
const MAX_BATCH_BYTES = 10 * 1024 * 1024;
const MAX_VULN_BYTES = 4 * 1024 * 1024;
const VALID_OSV_ID = /^[A-Za-z0-9._-]+$/;

interface Stub { id: string; modified?: string }

function parseStubList(raw: unknown): Stub[] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const vulns = (raw as { vulns?: unknown }).vulns;
  if (vulns === undefined) return [];
  if (!Array.isArray(vulns)) return undefined;
  const out: Stub[] = [];
  for (const item of vulns) {
    if (!item || typeof item !== 'object') return undefined;
    const { id, modified } = item as { id?: unknown; modified?: unknown };
    if (typeof id !== 'string' || id.length === 0 || id.length > 200 || id === '.' || id === '..' || !VALID_OSV_ID.test(id)) {
      return undefined;
    }
    out.push({ id, ...(typeof modified === 'string' ? { modified } : {}) });
  }
  return out;
}

/** Row of the `vulnerabilities` table for an OSV record. The id is the CVE, else the GHSA id, else the OSV id. */
export function vulnerabilityRow(v: OsvVuln) {
  const aliases = v.aliases ?? [];
  const cveId = [v.id, ...aliases].find((a) => a.startsWith('CVE-')) ?? null;
  const { severity, cvssScore } = assessSeverity(v);
  const fixed = (v.affected ?? []).flatMap((a) => (a.ranges ?? []).flatMap((r) => (r.events ?? []).map((e) => e.fixed)));
  return {
    id: cveId ?? aliases.find((a) => a.startsWith('GHSA-')) ?? v.id,
    osvId: v.id,
    aliases,
    cveId,
    summary: v.summary ?? null,
    severity,
    cvssScore,
    cvssVector: cvssV3Vector(v),
    cwes: v.database_specific?.cwe_ids ?? [],
    fixed: [...new Set(fixed.filter((f): f is string => typeof f === 'string'))],
    fetchedAt: new Date(),
  };
}

/** Advisory stubs per purl, same order. undefined = the request failed: the caller keeps the old matches. */
async function queryStubs(base: string, purls: string[]): Promise<Array<Stub[] | undefined>> {
  const out: Array<Stub[] | undefined> = [];
  for (let i = 0; i < purls.length; i += BATCH) {
    const chunk = purls.slice(i, i + BATCH);
    try {
      const res = await fetch(`${base}/querybatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queries: chunk.map((purl) => ({ package: { purl } })) }),
        signal: AbortSignal.timeout(20_000),
        redirect: 'error',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await readBoundedJson<{ results?: unknown[] }>(res, MAX_BATCH_BYTES);
      if (!Array.isArray(data.results) || data.results.length !== chunk.length) throw new Error('Invalid OSV batch');
      for (const result of data.results) out.push(parseStubList(result));
    } catch {
      chunk.forEach(() => out.push(undefined));
    }
  }
  return out;
}

// querybatch only returns stubs (id, modified): severity, aliases and summary need the full record.
async function fetchRecords(base: string, ids: string[]): Promise<Map<string, OsvVuln>> {
  const records = new Map<string, OsvVuln>();
  for (let i = 0; i < ids.length; i += DETAIL_CONCURRENCY) {
    await Promise.all(ids.slice(i, i + DETAIL_CONCURRENCY).map(async (id) => {
      try {
        const r = await fetch(`${base}/vulns/${encodeURIComponent(id)}`, {
          signal: AbortSignal.timeout(10_000),
          redirect: 'error',
          cache: 'no-store',
        });
        if (r.ok) records.set(id, await readBoundedJson<OsvVuln>(r, MAX_VULN_BYTES));
      } catch { /* the component counts as failed and is retried by the next scan */ }
    }));
  }
  return records;
}

async function onlineMatches(purls: string[]) {
  const url = advisoryEndpoint(process.env.CRC_OSV_URL, OSV);
  const base = url && !url.search ? url.href.replace(/\/+$/, '') : null;
  const stubs = base ? await queryStubs(base, purls) : purls.map(() => undefined);
  const stubById = new Map<string, Stub>();
  for (const list of stubs) for (const s of list ?? []) stubById.set(s.id, s);

  // Advisories we hold and that were not modified since we loaded them need no request
  const ids = [...stubById.keys()];
  const known = ids.length === 0 ? [] : await prisma.vulnerability.findMany({
    where: { OR: [{ osvId: { in: ids } }, { aliases: { hasSome: ids } }] },
    select: { id: true, osvId: true, aliases: true, fetchedAt: true },
  });
  const catalogId = new Map<string, string>();
  for (const k of known) {
    for (const rid of [k.osvId, ...k.aliases]) {
      const modified = stubById.get(rid)?.modified;
      if (stubById.has(rid) && k.fetchedAt.getTime() > 0 && (!modified || k.fetchedAt >= new Date(modified))) catalogId.set(rid, k.id);
    }
  }
  const records = base ? await fetchRecords(base, ids.filter((id) => !catalogId.has(id))) : new Map<string, OsvVuln>();
  return { stubs, catalogId, records };
}

async function localMatches(purls: string[]) {
  const catalogue = await readLocalAdvisories();
  const records = new Map<string, OsvVuln>();
  const stubs = purls.map((purl) => catalogue?.get(purl)?.map((advisory) => {
    records.set(advisory.id, advisory);
    return { id: advisory.id };
  }));
  return { stubs, catalogId: new Map<string, string>(), records };
}

export interface NewMatch { componentKey: string; vulnerabilityId: string }

/**
 * Reconciles matches only for purls covered by the lookup. An unavailable source or uncovered purl preserves prior findings.
 */
export async function matchComponents(purls: string[]): Promise<{ added: NewMatch[]; failed: number }> {
  if (purls.length === 0) return { added: [], failed: 0 };
  const offline = isOffline();
  const { stubs, catalogId, records } = offline ? await localMatches(purls) : await onlineMatches(purls);

  const rows = new Map<string, ReturnType<typeof vulnerabilityRow>>();
  const wanted = new Map<string, Set<string>>();
  let failed = 0;
  purls.forEach((purl, i) => {
    const list = stubs[i];
    if (!list || list.some((s) => !catalogId.has(s.id) && !records.has(s.id))) { failed++; return; }
    const ofComponent = deduplicateVulns(list.filter((s) => records.has(s.id)).map((s) => records.get(s.id)!));
    const set = new Set(list.map((s) => catalogId.get(s.id)).filter((id): id is string => !!id));
    for (const v of ofComponent) {
      const row = vulnerabilityRow(v);
      // A local snapshot cannot certify freshness against the online source.
      if (offline) row.fetchedAt = new Date(0);
      rows.set(row.id, row);
      set.add(row.id);
    }
    wanted.set(purl, set);
  });

  const rowList = [...rows.values()];
  for (let i = 0; i < rowList.length; i += 100) {
    await prisma.$transaction(rowList.slice(i, i + 100).map(({ id, ...data }) => prisma.vulnerability.upsert({ where: { id }, create: { id, ...data }, update: data })));
  }

  const keys = [...wanted.keys()];
  const existing = keys.length === 0 ? [] : await prisma.vulnerabilityMatch.findMany({ where: { componentKey: { in: keys } }, select: { componentKey: true, vulnerabilityId: true } });
  const have = new Set(existing.map((m) => `${m.componentKey}\u0000${m.vulnerabilityId}`));
  const added: NewMatch[] = [];
  const stale: NewMatch[] = [];
  for (const [componentKey, set] of wanted) {
    for (const vulnerabilityId of set) if (!have.has(`${componentKey}\u0000${vulnerabilityId}`)) added.push({ componentKey, vulnerabilityId });
  }
  for (const m of existing) if (!wanted.get(m.componentKey)?.has(m.vulnerabilityId)) stale.push(m);

  if (added.length > 0) await prisma.vulnerabilityMatch.createMany({ data: added, skipDuplicates: true });
  for (let i = 0; i < stale.length; i += 500) {
    await prisma.vulnerabilityMatch.deleteMany({ where: { OR: stale.slice(i, i + 500) } });
  }
  return { added, failed };
}
