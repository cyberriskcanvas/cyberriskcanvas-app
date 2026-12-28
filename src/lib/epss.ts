import { prisma } from './db';
import { readBoundedJson } from './http';
import { advisoryEndpoint } from './networkMode';

const MAX_EPSS_BYTES = 4 * 1024 * 1024;

// EPSS (FIRST): probability that an advisory is exploited in the next 30 days. Daily scores per CVE.
const URL_BASE = 'https://api.first.org/data/v1/epss';
const BATCH = 100;

export interface Epss { epss: number; percentile: number }

/** Scores per CVE. A failed batch is left out, so those advisories keep their old score. */
export async function fetchEpss(cves: string[]): Promise<Map<string, Epss>> {
  const out = new Map<string, Epss>();
  const endpoint = advisoryEndpoint(process.env.CRC_EPSS_URL, URL_BASE);
  if (!endpoint) return out;
  for (let i = 0; i < cves.length; i += BATCH) {
    try {
      endpoint.searchParams.set('cve', cves.slice(i, i + BATCH).join(','));
      endpoint.searchParams.set('limit', String(BATCH));
      const res = await fetch(endpoint.href, { signal: AbortSignal.timeout(20_000), redirect: 'error', cache: 'no-store' });
      if (!res.ok) continue;
      const data = await readBoundedJson<{ data?: Array<{ cve?: string; epss?: string; percentile?: string }> }>(res, MAX_EPSS_BYTES);
      for (const d of data.data ?? []) {
        const epss = Number(d.epss), percentile = Number(d.percentile);
        if (d.cve && Number.isFinite(epss) && Number.isFinite(percentile)) out.set(d.cve, { epss, percentile });
      }
    } catch { /* offline or air-gapped: keep the last scores */ }
  }
  return out;
}

/** Refreshes the scores of all advisories with a CVE id. */
export async function refreshEpss(): Promise<number> {
  const rows = await prisma.vulnerability.findMany({ where: { cveId: { not: null } }, select: { cveId: true } });
  const scores = await fetchEpss(rows.map((r) => r.cveId!));
  if (scores.size === 0) return 0;
  const ids = [...scores.keys()];
  await prisma.$executeRaw`
    UPDATE "vulnerabilities" t SET "epss" = u.e, "epssPercentile" = u.p
    FROM unnest(${ids}::text[], ${ids.map((id) => scores.get(id)!.epss)}::float8[], ${ids.map((id) => scores.get(id)!.percentile)}::float8[]) AS u(id, e, p)
    WHERE t."cveId" = u.id`;
  return scores.size;
}
