import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { availableProjectName } from '@/utils/projectTransfer';
import {
  archiveFile, buildProjectArchive, dropMissingEvidence, PROJECT_ARCHIVE_FORMAT, PROJECT_ARCHIVE_VERSION, ProjectTransferError,
  readProjectArchive, rewriteReferences,
} from '../projectArchive';

const createdAt = '2026-12-01T10:00:00.000Z';
const pdf = strToU8('%PDF-1.7 manual');
const file = archiveFile('documents', 0, 'pdf', pdf);
const node = (data: object = {}) => ({ id: 'gateway', type: 'hardware', position: { x: 1, y: 2 }, data: { label: 'Gateway', ...data } });
const diagram = (nodes: unknown[] = [node()]) => ({ id: 'diagram-1', name: 'Main', nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 }, createdAt });
const content = (overrides: object = {}) => ({
  project: { name: 'Edge gateway', gateFailOn: 'critical' }, diagrams: [diagram()],
  documents: [{ id: 'doc-1', name: 'manual.pdf', createdAt, ...file }], ...overrides,
});
const files = new Map([[file.path, pdf]]);

function errorCode(work: () => unknown) {
  try {
    work();
  } catch (error) {
    if (error instanceof ProjectTransferError) return error.code;
    throw error;
  }
  return null;
}
const manifestCode = (manifest: string) => errorCode(() => readProjectArchive(zipSync({ 'project.json': strToU8(manifest) })));

describe('project archive', () => {
  it('returns the exported content and files', () => {
    const { manifest, files: read } = readProjectArchive(buildProjectArchive(content(), files));
    expect(manifest.project).toMatchObject({ name: 'Edge gateway', gateFailOn: 'critical', craClass: null });
    expect(manifest.diagrams[0].nodes).toEqual([node()]);
    expect([...read.get(file.path)!]).toEqual([...pdf]);
  });

  it('rejects foreign, newer and damaged files', () => {
    expect(errorCode(() => readProjectArchive(strToU8('plain text')))).toBe('not-an-archive');
    expect(errorCode(() => readProjectArchive(zipSync({ 'readme.txt': strToU8('hi') })))).toBe('unknown-format');
    expect(manifestCode('{')).toBe('damaged');
    expect(manifestCode(JSON.stringify({ format: 'cyberrisk-canvas-diagram' }))).toBe('unknown-format');
    expect(manifestCode(JSON.stringify({ format: PROJECT_ARCHIVE_FORMAT, formatVersion: PROJECT_ARCHIVE_VERSION + 1 }))).toBe('newer-format');
    expect(errorCode(() => readProjectArchive(buildProjectArchive(content(), new Map([[file.path, strToU8('%PDF-1.7 altered')]]))))).toBe('damaged');
    expect(errorCode(() => readProjectArchive(buildProjectArchive(content(), new Map())))).toBe('damaged');
  });

  it('rejects content that would break the editor or the database', () => {
    const code = (overrides: object) => errorCode(() => readProjectArchive(buildProjectArchive(content(overrides), files)));
    expect(code({ project: {} })).toBe('invalid');
    expect(code({ diagrams: [diagram([node(), node()])] })).toBe('invalid');
    expect(code({ diagrams: [diagram([node({ risks: 'none' })])] })).toBe('invalid');
    expect(code({ diagrams: [diagram([node({ risks: [{ id: 'r', likelihood: 9, impact: 1 }] })])] })).toBe('invalid');
    expect(code({ project: { name: 'a\0b' } })).toBe('invalid');
    expect(code({ evidence: [{ id: 'e', diagramId: 'other', measureId: 'm', name: 'x', mimeType: 'text/plain', createdAt, ...file }] })).toBe('invalid');
    expect(manifestCode(`{"format":"${PROJECT_ARCHIVE_FORMAT}","formatVersion":1,"project":{"name":"x","__proto__":{}}}`)).toBe('invalid');
  });

  it('rejects documents that are not PDF files', () => {
    const html = strToU8('<script>');
    const entry = archiveFile('documents', 0, 'pdf', html);
    expect(errorCode(() => readProjectArchive(buildProjectArchive(
      content({ documents: [{ id: 'doc-1', name: 'x.pdf', createdAt, ...entry }] }), new Map([[entry.path, html]]))))).toBe('invalid');
  });
});

describe('rewriteReferences', () => {
  it('replaces ids and removes accounts but keeps names', () => {
    const ids = new Map([['old-file', 'new-file'], ['old-diagram', 'new-diagram']]);
    expect(rewriteReferences({
      risks: [{ ownerUserId: 'u1', owner: 'Kim', decisionEvidence: { residual: ['old-file'] }, residualRisk: { assessedBy: 'Kim', assessedByUserId: 'u1' } }],
      measures: [{ evidenceFiles: [{ id: 'old-file', name: 'old-file.pdf' }], deputy: { userId: 'u2' } }],
      testLinks: [{ diagramId: 'old-diagram' }],
    }, ids)).toEqual({
      risks: [{ owner: 'Kim', decisionEvidence: { residual: ['new-file'] }, residualRisk: { assessedBy: 'Kim' } }],
      measures: [{ evidenceFiles: [{ id: 'new-file', name: 'old-file.pdf' }] }],
      testLinks: [{ diagramId: 'new-diagram' }],
    });
  });
});

it('drops links to files that could not be exported', () => {
  const measures = [{ id: 'm', title: 'M', status: 'open' as const, evidenceFiles: [{ id: 'a', name: 'a' }, { id: 'b', name: 'b' }] }];
  const [result] = dropMissingEvidence([node({ measures })], new Set(['b']));
  expect(result.data.measures![0].evidenceFiles).toEqual([{ id: 'b', name: 'b' }]);
});

it('finds a free project name', () => {
  expect(availableProjectName('Gateway', [])).toBe('Gateway');
  expect(availableProjectName('Gateway', ['Gateway', 'Gateway (2)'])).toBe('Gateway (3)');
});
