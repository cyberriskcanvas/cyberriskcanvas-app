import type { ComponentLifecycle, NodeData } from '@/types';
import { isDateKey } from './measurePlanning';

export const lifecycleFields = ['manufacturer', 'supportEnd', 'endOfLife', 'lifecycleSource'] as const;
export const manufacturerMaxLength = 160;
export const lifecycleSourceMaxLength = 1000;
export type LifecycleField = typeof lifecycleFields[number];

function cleanField(field: LifecycleField, value: unknown): string | undefined | null {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.includes('\0')) return null;
  const text = value.trim();
  if (!text) return undefined;
  if (field === 'supportEnd' || field === 'endOfLife') return isDateKey(text) && !text.startsWith('0000-') ? text : null;
  if (field === 'manufacturer') return text.length <= manufacturerMaxLength ? text : null;
  if (text.length > lifecycleSourceMaxLength || !/^https?:\/\//i.test(text)) return null;
  try {
    const url = new URL(text);
    return url.username || url.password || url.href.length > lifecycleSourceMaxLength ? null : url.href;
  } catch {
    return null;
  }
}

export function parseComponentLifecycle(value: unknown): ComponentLifecycle | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const lifecycle: ComponentLifecycle = {};
  for (const field of lifecycleFields) {
    const fieldValue = cleanField(field, input[field]);
    if (fieldValue === null) return null;
    if (fieldValue !== undefined) lifecycle[field] = fieldValue;
  }
  return lifecycle;
}

export function readComponentLifecycle(value: unknown): ComponentLifecycle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const lifecycle: ComponentLifecycle = {};
  for (const field of lifecycleFields) {
    const fieldValue = cleanField(field, input[field]);
    if (fieldValue) lifecycle[field] = fieldValue;
  }
  return lifecycle;
}

export function componentLifecycleRevision(data: Pick<NodeData, 'componentLifecycleRevision'>) {
  const revision = data.componentLifecycleRevision;
  return typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0 ? revision : 0;
}

export function lifecyclePatch(lifecycle: ComponentLifecycle, revision: number): Pick<NodeData, 'componentLifecycle' | 'componentLifecycleRevision'> {
  return { componentLifecycle: Object.keys(lifecycle).length ? lifecycle : undefined, componentLifecycleRevision: revision };
}

export function lifecycleMilestones(lifecycle: ComponentLifecycle, today = new Date().toISOString().slice(0, 10)) {
  return {
    supportEnded: !!lifecycle.supportEnd && lifecycle.supportEnd < today,
    endOfLifeReached: !!lifecycle.endOfLife && lifecycle.endOfLife <= today,
  };
}
