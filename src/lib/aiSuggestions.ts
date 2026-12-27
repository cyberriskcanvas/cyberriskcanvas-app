import type { CweSuggestion, IECSuggestion, ThreatScenario } from '@/types/ai';

const STRIDE = ['S', 'T', 'R', 'I', 'D', 'E'] as const;
const PRIORITIES = ['critical', 'high', 'medium'] as const;
const SCORES = [1, 2, 3, 4, 5] as const;
const CWE = /^CWE-\d{1,6}$/;

export const asRecord = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

export const promptText = (value: unknown, length = 200) =>
  typeof value === 'string' ? value.trim().slice(0, length) : '';

export function readSuggestionList<T>(text: string, validate: (item: unknown) => T | null, limit: number): T[] | null {
  const content = text.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '');
  try {
    const parsed: unknown = JSON.parse(content);
    if (!Array.isArray(parsed)) return null;
    const items = parsed.slice(0, limit).map(validate).filter((value): value is T => value !== null);
    return parsed.length > 0 && items.length === 0 ? null : items;
  } catch {
    return null;
  }
}

export function readCweSuggestion(value: unknown): CweSuggestion | null {
  const item = asRecord(value);
  if (!item) return null;
  const id = promptText(item.id);
  const name = promptText(item.name);
  const relevance = promptText(item.relevance, 1000);
  const stride = STRIDE.find((type) => type === item.stride);
  return CWE.test(id) && name && relevance && stride ? { id, name, relevance, stride } : null;
}

export function readIecSuggestion(value: unknown): IECSuggestion | null {
  const item = asRecord(value);
  if (!item) return null;
  const requirementId = promptText(item.requirementId);
  const priority = PRIORITIES.find((type) => type === item.priority);
  const reason = promptText(item.reason, 1000);
  return /^CR [1-7]\.\d{1,2}(?: RE \d{1,2})?$/.test(requirementId) && priority && reason
    ? { requirementId, priority, reason } : null;
}

export function readThreatScenario(value: unknown, labels: ReadonlyMap<string, string>): ThreatScenario | null {
  const item = asRecord(value);
  if (!item || !Array.isArray(item.affectedComponents)) return null;
  const name = promptText(item.name);
  const description = promptText(item.description, 2000);
  const stride = STRIDE.find((type) => type === item.stride);
  const likelihood = SCORES.find((score) => score === item.likelihood);
  const impact = SCORES.find((score) => score === item.impact);
  const targets = item.affectedComponents.slice(0, 30).map((label) => labels.get(promptText(label).toLowerCase()));
  if (!name || !description || !stride || !likelihood || !impact || !targets.length || targets.some((label) => !label)) return null;
  const componentIds = [...new Set(targets.filter((label): label is string => !!label))];
  const cweIds = Array.isArray(item.cweIds) ? [...new Set(item.cweIds.slice(0, 8).map((id) => promptText(id)).filter((id) => CWE.test(id)))] : [];
  return { name, description, stride, componentIds, cweIds, likelihood, impact };
}

export const aiReviewDecisionLimit = 1000;

export function readAiReviewDecision(value: unknown, note: unknown) {
  const decision = value === 'accepted' || value === 'dismissed' ? value : null;
  if (!decision || typeof note !== 'string' || note.length > aiReviewDecisionLimit || !note.trim()) return null;
  return { decision, decisionNote: note.trim() };
}
