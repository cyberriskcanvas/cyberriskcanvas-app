import { describe, expect, it } from 'vitest';
import { resolveAiConfig } from '../aiProvider';
import { readCweSuggestion, readIecSuggestion, readSuggestionList, readThreatScenario } from '../aiSuggestions';

describe('AI deployment configuration', () => {
  const local = {
    CRC_AI_PROVIDER: 'openai-compatible', CRC_AI_BASE_URL: 'http://ollama:11434/v1/',
    CRC_AI_MODEL: 'installed-model', ANTHROPIC_API_KEY: 'legacy-key',
  };

  it('keeps existing Anthropic setup in connected deployments', () => {
    expect(resolveAiConfig({ ANTHROPIC_API_KEY: 'legacy-key' }, false)?.provider).toBe('anthropic');
    expect(resolveAiConfig({ ANTHROPIC_API_KEY: 'legacy-key' }, true)).toBeNull();
    expect(resolveAiConfig({ ...local, CRC_AI_PROVIDER: 'disabled' }, false)).toBeNull();
  });

  it('honors only the selected endpoint and checks the exact approved offline origin', () => {
    expect(resolveAiConfig(local, false)).toMatchObject({
      provider: 'openai-compatible', model: 'installed-model', endpoint: new URL('http://ollama:11434/v1/chat/completions'),
    });
    expect(resolveAiConfig({ ...local, CRC_AI_BASE_URL: '' }, false)).toBeNull();
    expect(resolveAiConfig(local, true)).toBeNull();
    expect(resolveAiConfig({ ...local, CRC_AI_OFFLINE_ORIGIN: 'http://ollama:11435' }, true)).toBeNull();
    expect(resolveAiConfig({ ...local, CRC_AI_OFFLINE_ORIGIN: 'http://ollama:11434' }, true)?.provider).toBe('openai-compatible');
    expect(resolveAiConfig({ ...local, CRC_AI_BASE_URL: 'http://user:pass@ollama:11434/v1' }, false)).toBeNull();
  });
});

describe('model output', () => {
  it('accepts fenced JSON and filters malformed CWE and IEC suggestions', () => {
    const cwe = { id: 'CWE-20', name: 'Validation', relevance: 'Input is processed', stride: 'T' };
    const text = '\x60\x60\x60json\n' + JSON.stringify([cwe, { ...cwe, id: 'wrong' }]) + '\n\x60\x60\x60';
    expect(readSuggestionList(text, readCweSuggestion, 5)).toEqual([cwe]);
    expect(readSuggestionList('[]', readIecSuggestion, 5)).toEqual([]);
    expect(readSuggestionList('[{"requirementId":"bogus"}]', readIecSuggestion, 5)).toBeNull();
  });

  it('allows only known diagram references and accepts only valid scores', () => {
    const labels = new Map([['c1', 'controller'], ['c2', 'database']]);
    const scenario = { name: 'Tampered input', description: 'Untrusted input affects data integrity.',
      stride: 'T', affectedComponents: ['C2', 'C2'], likelihood: 2, impact: 4, cweIds: ['CWE-20', 'wrong'] };
    expect(readThreatScenario(scenario, labels)).toMatchObject({ componentIds: ['database'], cweIds: ['CWE-20'] });
    expect(readThreatScenario({ ...scenario, affectedComponents: ['C2', 'C3'] }, labels)).toBeNull();
    expect(readThreatScenario({ ...scenario, impact: 6 }, labels)).toBeNull();
  });
});
