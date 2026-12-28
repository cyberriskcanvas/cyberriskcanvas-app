import { open } from 'node:fs/promises';
import path from 'node:path';
import { Ajv } from 'ajv';
import type { OsvVuln } from './cvss';

const MAX_BYTES = 32 * 1024 * 1024;
let cachedCatalogue: { filePath: string; fingerprint: string; map: Map<string, OsvVuln[]> } | null = null;
type Catalogue = { version: 1; packages: Record<string, OsvVuln[]> };
const text = { type: 'string' };
const strings = { type: 'array', items: text };
const validate = new Ajv().compile<Catalogue>({
  type: 'object',
  required: ['version', 'packages'],
  properties: {
    version: { const: 1 },
    packages: {
      type: 'object',
      additionalProperties: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', minLength: 1, maxLength: 200 },
            aliases: strings,
            summary: text,
            modified: text,
            severity: {
              type: 'array',
              items: { type: 'object', required: ['type', 'score'], properties: { type: text, score: text } },
            },
            database_specific: {
              type: 'object',
              properties: { severity: text, cvss_score: { type: 'number', minimum: 0, maximum: 10 }, cwe_ids: strings },
            },
            affected: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ranges: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: { events: { type: 'array', items: { type: 'object', properties: { fixed: text } } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
});

export function parseLocalAdvisories(raw: unknown): Map<string, OsvVuln[]> | null {
  if (!validate(raw)) return null;
  const entries = Object.entries(raw.packages);
  const versioned = entries.every(([purl]) => {
    const packageVersion = purl.split(/[?#]/, 1)[0];
    const separator = packageVersion.lastIndexOf('@');
    return packageVersion.startsWith('pkg:') && separator > Math.max(4, packageVersion.lastIndexOf('/')) && separator < packageVersion.length - 1;
  });
  return versioned ? new Map(entries) : null;
}

export async function readLocalAdvisories(): Promise<Map<string, OsvVuln[]> | null> {
  const filePath = process.env.CRC_ADVISORY_FILE?.trim();
  if (!filePath) return null;
  if (!path.isAbsolute(filePath)) {
    console.warn('[advisories] CRC_ADVISORY_FILE must be an absolute path');
    return null;
  }
  try {
    const file = await open(filePath, 'r');
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > MAX_BYTES) {
        console.warn('[advisories] CRC_ADVISORY_FILE is not a regular file or exceeds 32 MiB');
        return null;
      }
      const fingerprint = `${info.ino}:${info.size}:${info.mtimeMs}`;
      if (cachedCatalogue && cachedCatalogue.filePath === filePath && cachedCatalogue.fingerprint === fingerprint) {
        return cachedCatalogue.map;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      const buf = Buffer.alloc(64 * 1024);
      while (true) {
        const { bytesRead } = await file.read(buf, 0, buf.length, null);
        if (bytesRead === 0) break;
        total += bytesRead;
        if (total > MAX_BYTES) {
          console.warn('[advisories] CRC_ADVISORY_FILE grew beyond 32 MiB while reading');
          return null;
        }
        chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
      }
      const parsed = parseLocalAdvisories(JSON.parse(Buffer.concat(chunks, total).toString('utf8')));
      if (!parsed) {
        console.warn('[advisories] CRC_ADVISORY_FILE failed schema validation');
        return null;
      }
      cachedCatalogue = { filePath, fingerprint, map: parsed };
      return parsed;
    } finally { await file.close(); }
  } catch (err) {
    console.warn('[advisories] failed to read CRC_ADVISORY_FILE:', err instanceof Error ? err.message : err);
    return null;
  }
}
