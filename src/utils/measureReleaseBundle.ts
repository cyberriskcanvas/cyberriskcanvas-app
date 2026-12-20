import { measureEvidenceDownloadHref, type MeasureEvidenceFile } from './measureEvidence';
import type { MeasureRelease, MeasureReleaseExportRow } from './measureReleasePdf';
import type { Prisma } from '@/generated/prisma/client';
import { buildReleaseArchive, releaseJson } from './releaseArchive';
export { bundleEvidencePath, MAX_BUNDLE_EVIDENCE_MIB, ReleaseArchiveLimitError as MeasureBundleLimitError } from './releaseArchive';

export type MeasureReleaseBundleRow = MeasureReleaseExportRow & {
  diagramId: string;
  componentId: string;
  measureId: string;
  evidenceFiles: MeasureEvidenceFile[];
};

type EvidenceReference = Pick<MeasureReleaseBundleRow, 'diagramId' | 'diagramName' | 'componentId' | 'componentLabel' | 'measureId'> & {
  measureTitle: string;
  recordedName: string;
};

type BundleEvidence = {
  id: string;
  file: MeasureEvidenceFile | null;
  references: EvidenceReference[];
};

export function collectBundleEvidence(rows: readonly MeasureReleaseBundleRow[]): BundleEvidence[] {
  const files = new Map<string, BundleEvidence>();
  for (const { diagramId, diagramName, componentId, componentLabel, measureId, title, evidenceFiles } of rows) {
    for (const file of evidenceFiles) {
      // Older snapshots can contain a stale ID on a different measure. Keep that reference marked unavailable.
      const key = file.available ? file.id : JSON.stringify([file.id, diagramId, componentId, measureId]);
      const entry = files.get(key) ?? { id: file.id, file: file.available ? file : null, references: [] };
      entry.references.push({ diagramId, diagramName, componentId, componentLabel, measureId, measureTitle: title, recordedName: file.name });
      files.set(key, entry);
    }
  }
  return [...files.values()];
}

export async function buildMeasureReleaseBundle({
  projectId, versionId, release, releaseGate, releaseBasis, rows, renderPdf, csv, signal, onProgress,
}: {
  projectId: string;
  versionId: string;
  release: MeasureRelease;
  releaseGate?: Prisma.JsonObject | null;
  releaseBasis?: Prisma.JsonObject | null;
  rows: readonly MeasureReleaseBundleRow[];
  renderPdf: () => Promise<Uint8Array>;
  csv: string;
  signal: AbortSignal;
  onProgress: (processed: number, total: number) => void;
}) {
  const originals = collectBundleEvidence(rows).map(({ id, file, references }) => ({
    id, file: file && { ...file, href: measureEvidenceDownloadHref(projectId, id, versionId) }, references,
  }));
  const documents = {
    measuresPdf: 'measures.pdf', measuresCsv: 'measures.csv',
    ...(releaseGate && { releaseGate: 'release-gate.json' }),
    ...(releaseBasis && { releaseBasis: 'release-basis.json' }),
  };
  return buildReleaseArchive({
    originals, documentCount: Object.keys(documents).length + 1, signal, onProgress,
    makeDocuments: async (evidence) => ({
      [documents.measuresPdf]: await renderPdf(),
      [documents.measuresCsv]: csv,
      ...(releaseGate && documents.releaseGate && { [documents.releaseGate]: releaseJson(releaseGate) }),
      ...(releaseBasis && documents.releaseBasis && { [documents.releaseBasis]: releaseJson(releaseBasis) }),
      'manifest.json': releaseJson({
        formatVersion: 1,
        product: { id: projectId, name: release.projectName },
        release: { id: versionId, number: release.number, label: release.label, frozenAt: release.frozenAt?.toISOString() ?? null },
        documents,
        evidence,
      }),
    }),
  });
}
