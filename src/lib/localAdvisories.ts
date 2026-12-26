import { open } from 'node:fs/promises';
import { Ajv } from 'ajv';
import type { OsvVuln } from './cvss';

const MAX_BYTES = 32 * 1024 * 1024;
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
  const path = process.env.CRC_ADVISORY_FILE?.trim();
  if (!path) return null;
  try {
    const file = await open(path, 'r');
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > MAX_BYTES) return null;
      const buffer = await file.readFile();
      return buffer.byteLength <= MAX_BYTES ? parseLocalAdvisories(JSON.parse(buffer.toString('utf8'))) : null;
    } finally { await file.close(); }
  } catch {
    return null;
  }
}
