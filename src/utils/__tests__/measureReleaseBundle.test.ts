import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import {
  buildMeasureReleaseBundle, bundleEvidencePath, collectBundleEvidence, MAX_BUNDLE_EVIDENCE_MIB, type MeasureReleaseBundleRow,
} from '../measureReleaseBundle';

function row(measureId: string, evidenceFiles: MeasureReleaseBundleRow['evidenceFiles']): MeasureReleaseBundleRow {
  return {
    projectName: 'Product', versionNumber: 1, diagramId: 'diagram', diagramName: 'Application',
    componentId: 'api', componentLabel: 'API', measureId, title: `Measure ${measureId}`,
    owner: '', dueDate: null, status: 'open', verification: 'not-applicable', tests: [], evidenceFiles,
  };
}

describe('release evidence bundle', () => {
  it('includes the archived CI decision and release basis in the ZIP and manifest when recorded', async () => {
    const releaseGate = { schemaVersion: 1, pass: true, failOn: 'critical' };
    const releaseBasis = { schemaVersion: 1, checklist: {}, operatingProfile: null };
    const args = {
      projectId: 'product', versionId: 'release',
      release: { projectName: 'Product', number: 1, label: '', frozenAt: null, diagramNamesMissing: false },
      rows: [], renderPdf: async () => new Uint8Array(), csv: '',
      signal: new AbortController().signal, onProgress: () => {},
    };
    for (const [decision, basis] of [[releaseGate, releaseBasis], [null, releaseBasis], [null, null]] as const) {
      const { blob } = await buildMeasureReleaseBundle({ ...args, releaseGate: decision, releaseBasis: basis });
      const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
      const gatePath = 'release-gate.json';
      expect(manifest.documents.releaseGate).toBe(decision ? gatePath : undefined);
      expect(files[gatePath] && JSON.parse(new TextDecoder().decode(files[gatePath]))).toEqual(decision ?? undefined);
      const basisPath = 'release-basis.json';
      expect(manifest.documents.releaseBasis).toBe(basis ? basisPath : undefined);
      expect(files[basisPath] && JSON.parse(new TextDecoder().decode(files[basisPath]))).toEqual(basis ?? undefined);
    }
  });

  it('creates portable paths that preserve extensions and distinguish identical filenames', () => {
    const name = '../Sichtprüfung\\Gateway report.PDF';
    expect(bundleEvidencePath(0, name)).toBe('evidence/001-Sichtprufung-Gateway-report.PDF');
    expect(bundleEvidencePath(1, name)).toBe('evidence/002-Sichtprufung-Gateway-report.PDF');
    expect(bundleEvidencePath(2, '...')).toBe('evidence/003-file');
    expect(bundleEvidencePath(3, 'a'.repeat(250) + '.txt')).toBe(`evidence/004-${'a'.repeat(80)}.txt`);
  });

  it('collects shared evidence once and keeps stale references unavailable', () => {
    const file = { id: 'report', name: 'Report.txt', available: true, size: 12 };
    const evidence = collectBundleEvidence([
      row('first', [file]),
      row('second', [{ ...file, name: 'Original label.txt' }]),
      row('stale', [{ ...file, available: false, size: null }]),
    ]);

    expect(evidence).toHaveLength(2);
    expect(evidence[0]).toMatchObject({
      file,
      references: [
        { diagramId: 'diagram', measureId: 'first', measureTitle: 'Measure first', recordedName: 'Report.txt' },
        { diagramId: 'diagram', measureId: 'second', measureTitle: 'Measure second', recordedName: 'Original label.txt' },
      ],
    });
    expect(evidence[1]).toMatchObject({ id: 'report', file: null, references: [{ measureId: 'stale' }] });
  });

  it('rejects oversized releases before generating documents or requesting files', async () => {
    const size = MAX_BUNDLE_EVIDENCE_MIB * 1024 * 1024 + 1;
    await expect(buildMeasureReleaseBundle({
      projectId: 'product', versionId: 'release',
      release: { projectName: 'Product', number: 1, label: '', frozenAt: null, diagramNamesMissing: false },
      rows: [row('large', [{ id: 'large-file', name: 'Large attachment.pdf', available: true, size }])],
      renderPdf: async () => { throw new Error('The PDF was generated before checking the size'); },
      csv: '',
      signal: new AbortController().signal,
      onProgress: () => { throw new Error('The evidence was requested before checking the size'); },
    })).rejects.toMatchObject({ limit: 'size' });
  });
});
