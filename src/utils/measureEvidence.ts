import type { Measure } from '@/types';

export type MeasureEvidenceFile = { id: string; name: string; available: boolean; size: number | null };
export type EvidenceRecord = { id: string; name: string; size: number; diagramId: string; measureId: string; removedAt: Date | null };

export function measureEvidenceFiles(
  measure: Pick<Measure, 'id' | 'evidenceFiles'>,
  diagramId: string,
  records: ReadonlyMap<string, EvidenceRecord>,
  frozen: boolean,
): MeasureEvidenceFile[] {
  const seen = new Set<string>();
  return (measure.evidenceFiles ?? []).flatMap(({ id, name }) => {
    if (seen.has(id)) return [];
    seen.add(id);
    const record = records.get(id);
    const matches = record?.diagramId === diagramId && record.measureId === measure.id;
    if (!frozen && matches && record.removedAt) return [];
    return [{ id, name: !frozen && matches ? record.name : name, available: matches, size: matches ? record.size : null }];
  });
}

export function measureEvidenceDownloadHref(projectId: string, evidenceId: string, versionId?: string) {
  const query = new URLSearchParams({ download: '1' });
  if (versionId !== undefined) query.set('version', versionId);
  return `/api/projects/${encodeURIComponent(projectId)}/evidence/${encodeURIComponent(evidenceId)}?${query}`;
}
