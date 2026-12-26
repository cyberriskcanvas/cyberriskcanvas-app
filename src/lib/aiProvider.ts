import Anthropic from '@anthropic-ai/sdk';
import { isOffline } from './networkMode';

const TIMEOUT_MS = 60_000;
const ANTHROPIC_MODEL = 'claude-sonnet-4-6';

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

export async function requestAiText(config: AiConfig, prompt: string, maxTokens: number): Promise<string> {
  const messages = [{ role: 'user' as const, content: prompt }];
  if (config.provider === 'anthropic') {
    const client = new Anthropic({ apiKey: config.key, timeout: TIMEOUT_MS, maxRetries: 0 });
    const result = await client.messages.create({ model: config.model, max_tokens: maxTokens, messages });
    return result.content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('\n');
  }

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
  const result = await response.json() as { choices?: { message?: { content?: unknown } }[] };
  const text = result.choices?.[0]?.message?.content;
  if (typeof text !== 'string') throw new Error('Invalid model response');
  return text;
}
