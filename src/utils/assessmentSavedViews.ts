import { assessmentSorts, riskAssessmentGroupings, type AssessmentFilters, type AssessmentTableView } from './riskAssessmentTable';

export const maxAssessmentViewNameLength = 80;

export type AssessmentSavedView = {
  name: string;
  search: string;
  filters: AssessmentFilters;
};

export function assessmentViewStoragePrefix(userId: string, diagramId: string, table: AssessmentTableView) {
  return `crc-assessment-views-v1:${JSON.stringify([userId, diagramId, table])}:`;
}

export function assessmentViewStorageKey(prefix: string, name: string) {
  return prefix + name.trim().normalize('NFC').toLowerCase();
}

export function readAssessmentSavedView(raw: string | null): AssessmentSavedView | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { name, search, filters } = value as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim() || name.length > maxAssessmentViewNameLength ||
      typeof search !== 'string' || !filters || typeof filters !== 'object') return null;
  const { component, status, owner, level, sort, reviewDue = false, groupBy } = filters as Record<string, unknown>;
  const knownSort = assessmentSorts.find((key) => key === sort);
  if (typeof component !== 'string' || typeof status !== 'string' || typeof owner !== 'string' ||
      typeof level !== 'string' || typeof reviewDue !== 'boolean' || !knownSort) return null;
  const knownGrouping = riskAssessmentGroupings.find((key) => key === groupBy) ?? 'none';
  return { name: name.trim(), search, filters: { component, status, owner, level, reviewDue, sort: knownSort, groupBy: knownGrouping } };
}
