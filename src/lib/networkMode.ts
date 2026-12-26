export function isOffline(): boolean {
  return ['1', 'true'].includes(process.env.CRC_OFFLINE_MODE?.trim().toLowerCase() ?? '');
}

/** Overrides are operator configuration. Invalid overrides must never fall back to a public service. */
export function advisoryEndpoint(override: string | undefined, fallback: string): URL | null {
  if (isOffline()) return null;
  try {
    const url = new URL(override?.trim() || fallback);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}
