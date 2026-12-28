import Anthropic from '@anthropic-ai/sdk';
import { readBoundedJson } from './http';
import { isOffline } from './networkMode';

const TIMEOUT_MS = 60_000;
const ANTHROPIC_MODEL = 'claude-sonnet-4-6';
const MAX_AI_RESPONSE_BYTES = 2 * 1024 * 1024;
const USER_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_USER_PER_MINUTE = 20;
const MAX_CONCURRENT_PER_USER = 3;
const MAX_CONCURRENT_GLOBAL = 12;

let activeGlobal = 0;
const activeByUser = new Map<string, number>();
const timestampsByUser = new Map<string, number[]>();

function acquireAiSlot(userId?: string): () => void {
  if (activeGlobal >= MAX_CONCURRENT_GLOBAL) throw new Error('AI concurrency limit reached');
  if (userId) {
    const now = Date.now();
    const recent = (timestampsByUser.get(userId) ?? []).filter((t) => now - t < USER_WINDOW_MS);
    if (recent.length >= MAX_REQUESTS_PER_USER_PER_MINUTE) throw new Error('AI rate limit reached');
    const userActive = activeByUser.get(userId) ?? 0;
    if (userActive >= MAX_CONCURRENT_PER_USER) throw new Error('AI user concurrency limit reached');
    recent.push(now);
    timestampsByUser.set(userId, recent);
    activeByUser.set(userId, userActive + 1);
  }
  activeGlobal += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeGlobal = Math.max(0, activeGlobal - 1);
    if (userId) {
      const remaining = (activeByUser.get(userId) ?? 1) - 1;
      if (remaining <= 0) activeByUser.delete(userId);
      else activeByUser.set(userId, remaining);
    }
  };
}

type AiConfig =
  | { provider: 'anthropic'; model: string; key: string }
  | { provider: 'openai-compatible'; model: string; endpoint: URL; key?: string };

function parseHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.search && !url.hash && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function resolveAiConfig(env: Readonly<Record<string, string | undefined>>, offline: boolean): AiConfig | null {
  const provider = env.CRC_AI_PROVIDER?.trim() || 'anthropic';
  const model = env.CRC_AI_MODEL?.trim();
  if (provider === 'anthropic') {
    const key = env.ANTHROPIC_API_KEY?.trim();
    return !offline && key ? { provider, key, model: model || ANTHROPIC_MODEL } : null;
  }
  if (provider !== 'openai-compatible' || !model) return null;
  const base = parseHttpUrl(env.CRC_AI_BASE_URL?.trim() ?? '');
  if (!base) return null;
  if (offline) {
    const allowed = parseHttpUrl(env.CRC_AI_OFFLINE_ORIGIN?.trim() ?? '');
    if (!allowed || allowed.pathname !== '/' || allowed.origin !== base.origin) return null;
  }
  const endpoint = new URL(base);
  endpoint.pathname = base.pathname.replace(/\/+$/, '') + '/chat/completions';
  return { provider, model, endpoint, key: env.CRC_AI_API_KEY?.trim() || undefined };
}

export function getAiConfig() {
  return resolveAiConfig(process.env, isOffline());
}

export async function requestAiText(
  config: AiConfig,
  prompt: string,
  maxTokens: number,
  options?: { userId?: string; system?: string },
): Promise<string> {
  const release = acquireAiSlot(options?.userId);
  try {
    const userMessage = { role: 'user' as const, content: prompt };
    if (config.provider === 'anthropic') {
      const client = new Anthropic({ apiKey: config.key, timeout: TIMEOUT_MS, maxRetries: 0 });
      const result = await client.messages.create({
        model: config.model,
        max_tokens: maxTokens,
        ...(options?.system ? { system: options.system } : {}),
        messages: [userMessage],
      });
      return result.content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('\n');
    }

    const messages = options?.system
      ? [{ role: 'system' as const, content: options.system }, userMessage]
      : [userMessage];
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.key ? { Authorization: `Bearer ${config.key}` } : {}),
      },
      body: JSON.stringify({ model: config.model, max_tokens: maxTokens, messages, stream: false }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Model request failed');
    const result = await readBoundedJson<{ choices?: { message?: { content?: unknown } }[] }>(response, MAX_AI_RESPONSE_BYTES);
    const text = result.choices?.[0]?.message?.content;
    if (typeof text !== 'string') throw new Error('Invalid model response');
    return text;
  } finally {
    release();
  }
}
