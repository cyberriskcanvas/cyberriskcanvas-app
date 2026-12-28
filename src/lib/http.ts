/**
 * Reads a fetch Response body up to `maxBytes`, aborting early if exceeded, and parses JSON.
 */
export async function readBoundedJson<T = unknown>(response: Response, maxBytes: number): Promise<T> {
  const contentLength = response.headers?.get('content-length');
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error('Response exceeded size limit');
    }
  }
  const reader = response.body?.getReader();
  if (!reader) {
    if (typeof response.text === 'function') {
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('Response exceeded size limit');
      return JSON.parse(text) as T;
    }
    const parsed = await response.json();
    if (Buffer.byteLength(JSON.stringify(parsed) ?? '', 'utf8') > maxBytes) {
      throw new Error('Response exceeded size limit');
    }
    return parsed as T;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error('Response exceeded size limit');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(merged)) as T;
}
