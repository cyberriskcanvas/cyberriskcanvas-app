import { createHash } from 'node:crypto';
import { strToU8, unzipSync, zipSync } from 'fflate';
import type { DiagramEdge, DiagramNode } from '@/types';
import { isCraClass } from '@/data/conformity';
import { TR03185_REQUIREMENTS } from '@/data/tr03185';
import { iecCategory, iecScopeType, readIecLevelDraft } from '@/utils/iecSecurityLevels';
import { readSecurityRequirements } from '@/utils/productSecurityRequirements';
import { normalizeProductFamily, PRODUCT_FAMILY_MAX_LENGTH } from '@/utils/productFamily';
import { maxProjectArchiveBytes, type ProjectTransferErrorCode } from '@/utils/projectTransfer';
import { isSha256Hex } from '@/utils/validation';
import { isGateSeverity } from './ciGateRun';
import { sanitizeCraChecklist } from './craChecklist';
import { sanitizeDocData } from './docData';
import { sanitizeDismissed } from './modelCheckDismissed';
import { sanitizeOperatingProfile } from './protectionProfile';
import { sanitizeReadiness } from './readiness';
import { sanitizeSdlChecklist } from './sdlChecklist';
import { EVIDENCE_ALLOWED_MIMES, MAX_DOCS_PER_PROJECT, MAX_EVIDENCE_PER_MEASURE, MAX_EVIDENCE_SIZE, MAX_PDF_SIZE } from './uploadLimits';

// A product as one ZIP: project.json plus the uploaded files under files/.
// The archive comes from another installation, so everything in it is untrusted input.

export const PROJECT_ARCHIVE_FORMAT = 'cyberrisk-canvas-project';
/** Raise when an older app could no longer read the archive correctly. */
export const PROJECT_ARCHIVE_VERSION = 1;

const manifestName = 'project.json';
const maxManifestBytes = 80 * 1024 * 1024;
const maxNodes = 10_000;
const maxEdges = 50_000;
const maxRows = 200_000;
const maxText = 20_000;
const sdlIds: ReadonlySet<string> = new Set(TR03185_REQUIREMENTS.map(({ id }) => id));

export class ProjectTransferError extends Error {
  constructor(readonly code: ProjectTransferErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const invalid = (detail: string) => new ProjectTransferError('invalid', detail);

function object(v: unknown, at: string): Json {
  if (!isObject(v)) throw invalid(at);
  return v;
}

function list(v: unknown, at: string, max = maxRows): Json[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) throw invalid(at);
  return v.map((entry, i) => object(entry, `${at}[${i}]`));
}

function text(v: unknown, at: string, max = maxText): string {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw invalid(at);
  return v;
}

function optionalText(v: unknown, at: string, max = maxText): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length > max) throw invalid(at);
  return v;
}

function date(v: unknown, at: string): Date {
  const parsed = typeof v === 'string' ? new Date(v) : null;
  if (!parsed || !Number.isFinite(parsed.getTime())) throw invalid(at);
  return parsed;
}

const optionalDate = (v: unknown, at: string) => (v === undefined || v === null ? null : date(v, at));

const recordId = (v: unknown, at: string) => text(v, at, 200);

function uniqueIds(rows: { id: string }[], at: string) {
  if (new Set(rows.map(({ id }) => id)).size !== rows.length) throw invalid(`${at}: duplicate id`);
}

/** PostgreSQL rejects NUL in text and JSON; "__proto__" must not reach object literals. */
function rejectUnsafeJson(key: string, value: unknown) {
  if (key === '__proto__' || key.includes('\0') || (typeof value === 'string' && value.includes('\0'))) throw invalid('unsafe value');
  return value;
}

// ─── Diagram content ─────────────────────────────────────────────────────────

const nodeTypes = new Set(['hardware', 'software', 'boundary', 'note']);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Checks the shape the editor and the reports rely on; the values themselves are shown as text. */
function checkNodeData(data: Json, at: string) {
  if (typeof data.label !== 'string') throw invalid(`${at}.label`);
  for (const key of ['assets', 'threats', 'risks', 'measures', 'securityTests']) {
    for (const [i, item] of list(data[key], `${at}.${key}`).entries()) recordId(item.id, `${at}.${key}[${i}].id`);
  }
  for (const key of ['iec62443', 'cra']) {
    for (const [i, item] of list(data[key], `${at}.${key}`).entries()) recordId(item.requirementId, `${at}.${key}[${i}].requirementId`);
  }
  for (const [i, risk] of list(data.risks, at).entries()) {
    if (![risk.likelihood, risk.impact].every((n) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5)) throw invalid(`${at}.risks[${i}]`);
  }
  for (const [i, measure] of list(data.measures, at).entries()) list(measure.evidenceFiles, `${at}.measures[${i}].evidenceFiles`);
  for (const [i, test] of list(data.securityTests, at).entries()) {
    if (test.testSteps !== undefined && !Array.isArray(test.testSteps)) throw invalid(`${at}.securityTests[${i}].testSteps`);
  }
  if (data.sbomComponentKeys !== undefined && !Array.isArray(data.sbomComponentKeys)) throw invalid(`${at}.sbomComponentKeys`);
}

function readGraph(diagram: Json, at: string): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  const nodes = list(diagram.nodes, `${at}.nodes`, maxNodes);
  const edges = list(diagram.edges, `${at}.edges`, maxEdges);
  const ids = new Set(nodes.map((node, i) => recordId(node.id, `${at}.nodes[${i}].id`)));
  if (ids.size !== nodes.length) throw invalid(`${at}.nodes: duplicate id`);
  nodes.forEach((node, i) => {
    const here = `${at}.nodes[${i}]`;
    if (typeof node.type !== 'string' || !nodeTypes.has(node.type)) throw invalid(`${here}.type`);
    if (!isObject(node.position) || !finite(node.position.x) || !finite(node.position.y)) throw invalid(`${here}.position`);
    if (node.parentId !== undefined && node.parentId !== null && (typeof node.parentId !== 'string' || !ids.has(node.parentId))) throw invalid(`${here}.parentId`);
    checkNodeData(object(node.data, `${here}.data`), `${here}.data`);
  });
  const edgeIds = new Set(edges.map((edge, i) => {
    const id = recordId(edge.id, `${at}.edges[${i}].id`);
    if (typeof edge.source !== 'string' || typeof edge.target !== 'string') throw invalid(`${at}.edges[${i}]`);
    if (edge.data !== undefined && !isObject(edge.data)) throw invalid(`${at}.edges[${i}].data`);
    return id;
  }));
  if (edgeIds.size !== edges.length) throw invalid(`${at}.edges: duplicate id`);
  return { nodes: nodes as unknown as DiagramNode[], edges: edges as unknown as DiagramEdge[] };
}

function readViewport(v: unknown) {
  return isObject(v) && finite(v.x) && finite(v.y) && finite(v.zoom) && v.zoom > 0
    ? { x: v.x, y: v.y, zoom: v.zoom } : { x: 0, y: 0, zoom: 1 };
}

// ─── Manifest ────────────────────────────────────────────────────────────────

function readProject(raw: unknown) {
  const p = object(raw, 'project');
  const family = typeof p.productFamily === 'string' ? normalizeProductFamily(p.productFamily) : null;
  return {
    name: text(p.name, 'project.name', 500).trim(),
    description: optionalText(p.description, 'project.description'),
    notes: optionalText(p.notes, 'project.notes', 1_000_000),
    notesUpdatedByName: optionalText(p.notesUpdatedByName, 'project.notesUpdatedByName', 500),
    notesUpdatedAt: optionalDate(p.notesUpdatedAt, 'project.notesUpdatedAt'),
    iec62443: p.iec62443 === true,
    gateFailOn: isGateSeverity(p.gateFailOn) ? p.gateFailOn : 'high',
    craClass: isCraClass(p.craClass) ? p.craClass : null,
    intendedPurpose: optionalText(p.intendedPurpose, 'project.intendedPurpose'),
    productFamily: family && family.length <= PRODUCT_FAMILY_MAX_LENGTH ? family : null,
    supportPeriodEnd: optionalDate(p.supportPeriodEnd, 'project.supportPeriodEnd'),
    supportPeriodRationale: optionalText(p.supportPeriodRationale, 'project.supportPeriodRationale'),
    operatingProfile: sanitizeOperatingProfile(p.operatingProfile) ?? {},
    craChecklist: sanitizeCraChecklist(p.craChecklist),
    modelCheckDismissed: sanitizeDismissed(p.modelCheckDismissed),
    readiness: sanitizeReadiness(p.readiness),
    docData: isObject(p.docData) && Object.keys(p.docData).length ? sanitizeDocData(p.docData) : {},
    sdlChecklist: sanitizeSdlChecklist(p.sdlChecklist, sdlIds),
  };
}

function readComponent(c: Json, at: string) {
  if (c.licenses !== undefined && (!Array.isArray(c.licenses) || c.licenses.some((l) => typeof l !== 'string'))) throw invalid(`${at}.licenses`);
  return {
    name: optionalText(c.name, `${at}.name`, 256) ?? '',
    version: optionalText(c.version, `${at}.version`, 256),
    purl: optionalText(c.purl, `${at}.purl`, 1024),
    key: text(c.key, `${at}.key`, 2048),
    type: optionalText(c.type, `${at}.type`, 256),
    cpe: optionalText(c.cpe, `${at}.cpe`, 1024),
    supplier: optionalText(c.supplier, `${at}.supplier`, 256),
    licenses: (c.licenses as string[] | undefined) ?? [],
    hashes: Array.isArray(c.hashes) ? c.hashes.filter(isObject) : null,
    direct: typeof c.direct === 'boolean' ? c.direct : null,
  };
}

function readFileEntry(f: Json, at: string) {
  if (!Number.isSafeInteger(f.size) || (f.size as number) < 1 || !isSha256Hex(f.sha256)) throw invalid(at);
  return {
    id: recordId(f.id, `${at}.id`),
    path: text(f.path, `${at}.path`, 300),
    name: text(f.name, `${at}.name`, 500),
    size: f.size as number,
    sha256: f.sha256,
    createdAt: date(f.createdAt, `${at}.createdAt`),
  };
}

export function readManifest(raw: unknown) {
  if (!isObject(raw) || raw.format !== PROJECT_ARCHIVE_FORMAT || !Number.isSafeInteger(raw.formatVersion) || (raw.formatVersion as number) < 1) {
    throw new ProjectTransferError('unknown-format');
  }
  if ((raw.formatVersion as number) > PROJECT_ARCHIVE_VERSION) throw new ProjectTransferError('newer-format');

  const diagrams = list(raw.diagrams, 'diagrams', 1000).map((d, i) => ({
    id: recordId(d.id, `diagrams[${i}].id`),
    name: optionalText(d.name, `diagrams[${i}].name`, 500) ?? '',
    ...readGraph(d, `diagrams[${i}]`),
    viewport: readViewport(d.viewport),
    createdAt: date(d.createdAt, `diagrams[${i}].createdAt`),
  }));
  uniqueIds(diagrams, 'diagrams');
  const diagramIds = new Set(diagrams.map(({ id }) => id));
  const diagramRef = (v: unknown, at: string) => {
    if (typeof v !== 'string' || !diagramIds.has(v)) throw invalid(at);
    return v;
  };

  const documents = list(raw.documents, 'documents', MAX_DOCS_PER_PROJECT).map((d, i) => readFileEntry(d, `documents[${i}]`));
  uniqueIds(documents, 'documents');

  const perMeasure = new Map<string, number>();
  const evidence = list(raw.evidence, 'evidence', 10_000).map((e, i) => {
    const at = `evidence[${i}]`;
    const mimeType = text(e.mimeType, `${at}.mimeType`, 200);
    if (!Object.hasOwn(EVIDENCE_ALLOWED_MIMES, mimeType)) throw invalid(`${at}.mimeType`);
    const entry = { ...readFileEntry(e, at), mimeType, diagramId: diagramRef(e.diagramId, `${at}.diagramId`), measureId: recordId(e.measureId, `${at}.measureId`) };
    const key = JSON.stringify([entry.diagramId, entry.measureId]);
    perMeasure.set(key, (perMeasure.get(key) ?? 0) + 1);
    if (perMeasure.get(key)! > MAX_EVIDENCE_PER_MEASURE) throw invalid(`${at}: too many files`);
    return entry;
  });
  uniqueIds(evidence, 'evidence');

  const iecLevels = list(raw.iecLevels, 'iecLevels').map((r, i) => {
    const at = `iecLevels[${i}]`;
    const scopeType = iecScopeType(r.scopeType);
    const category = iecCategory(r.category);
    const draft = readIecLevelDraft(r);
    if (!scopeType || !category || !draft || !isSha256Hex(r.basis)) throw invalid(at);
    return {
      ...draft, scopeType, category, basis: r.basis,
      diagramId: diagramRef(r.diagramId, `${at}.diagramId`), scopeId: recordId(r.scopeId, `${at}.scopeId`),
      assessorName: text(r.assessorName, `${at}.assessorName`, 500), assessedAt: date(r.assessedAt, `${at}.assessedAt`),
    };
  });

  const analyses = list(raw.analyses, 'analyses').map((a, i) => {
    const at = `analyses[${i}]`;
    const vulnerabilityId = text(a.vulnerabilityId, `${at}.vulnerabilityId`, 200);
    if (!/^[A-Za-z0-9._-]+$/.test(vulnerabilityId)) throw invalid(`${at}.vulnerabilityId`);
    if (!['open', 'in_triage', 'affected', 'not_affected', 'fixed'].includes(a.status as string)) throw invalid(`${at}.status`);
    return {
      componentKey: text(a.componentKey, `${at}.componentKey`, 2048), vulnerabilityId, status: a.status as string,
      justification: optionalText(a.justification, `${at}.justification`),
      remediationCategory: optionalText(a.remediationCategory, `${at}.remediationCategory`, 100),
      remediationDetails: optionalText(a.remediationDetails, `${at}.remediationDetails`),
      remediationUrl: optionalText(a.remediationUrl, `${at}.remediationUrl`, 2048),
      suppressed: a.suppressed === true,
      updatedByName: optionalText(a.updatedByName, `${at}.updatedByName`, 500),
      createdAt: date(a.createdAt, `${at}.createdAt`),
      events: list(a.events, `${at}.events`).map((e, j) => ({
        at: date(e.at, `${at}.events[${j}].at`), actorName: text(e.actorName, `${at}.events[${j}].actorName`, 500),
        change: object(e.change, `${at}.events[${j}].change`), comment: optionalText(e.comment, `${at}.events[${j}].comment`),
      })),
    };
  });

  const missingFiles = Array.isArray(raw.missingFiles)
    ? raw.missingFiles.filter((name): name is string => typeof name === 'string').slice(0, 1000).map((name) => name.slice(0, 500)) : [];

  return {
    project: readProject(raw.project),
    versionLabel: optionalText(raw.versionLabel, 'versionLabel', 500) ?? '',
    securityRequirements: readSecurityRequirements(raw.securityRequirements),
    diagrams, documents, evidence, iecLevels, analyses, missingFiles,
    threatLibrary: list(raw.threatLibrary, 'threatLibrary').map((t, i) => {
      const at = `threatLibrary[${i}]`;
      if (typeof t.stride !== 'string' || !/^[STRIDE]$/.test(t.stride)) throw invalid(`${at}.stride`);
      return {
        name: text(t.name, `${at}.name`, 1000), stride: t.stride, cweId: optionalText(t.cweId, `${at}.cweId`, 100),
        description: optionalText(t.description, `${at}.description`), componentTypeHint: optionalText(t.componentTypeHint, `${at}.componentTypeHint`, 200),
        createdAt: date(t.createdAt, `${at}.createdAt`),
      };
    }),
    sboms: list(raw.sboms, 'sboms', 1000).map((s, i) => ({
      fileName: optionalText(s.fileName, `sboms[${i}].fileName`, 500) ?? '',
      part: optionalText(s.part, `sboms[${i}].part`, 500) ?? '',
      format: text(s.format, `sboms[${i}].format`, 100),
      uploadedAt: date(s.uploadedAt, `sboms[${i}].uploadedAt`),
      components: list(s.components, `sboms[${i}].components`).map((c, j) => readComponent(c, `sboms[${i}].components[${j}]`)),
    })),
  };
}

export type ProjectManifest = ReturnType<typeof readManifest>;

// ─── Archive ─────────────────────────────────────────────────────────────────

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** File entry of the manifest; its path inside the archive never contains a user-supplied name. */
export function archiveFile(kind: 'documents' | 'evidence', index: number, extension: string, bytes: Uint8Array) {
  return { path: `files/${kind}/${String(index + 1).padStart(4, '0')}.${extension}`, size: bytes.length, sha256: sha256(bytes) };
}

export function buildProjectArchive(content: Json, files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const manifest = strToU8(JSON.stringify({ format: PROJECT_ARCHIVE_FORMAT, formatVersion: PROJECT_ARCHIVE_VERSION, ...content }));
  const total = [...files.values()].reduce((sum, bytes) => sum + bytes.length, manifest.length);
  // Refuse here what the import would refuse later
  if (manifest.length > maxManifestBytes || total > maxProjectArchiveBytes) throw new ProjectTransferError('too-large');
  // Uploads are mostly PDF, PNG and XLSX, which do not compress further
  return zipSync({ [manifestName]: manifest, ...Object.fromEntries([...files].map(([path, bytes]) => [path, [bytes, { level: 0 as const }] as [Uint8Array, { level: 0 }]])) });
}

export function readProjectArchive(archive: Uint8Array): { manifest: ProjectManifest; files: Map<string, Uint8Array> } {
  if (archive.length > maxProjectArchiveBytes) throw new ProjectTransferError('too-large');
  let total = 0;
  let entries: Record<string, Uint8Array>;
  try {
    // ponytail: unpacks in memory and blocks the event loop meanwhile; stream to disk if the size limit has to grow
    entries = unzipSync(archive, {
      filter: ({ name, originalSize }) => {
        if (name !== manifestName && !name.startsWith('files/')) return false;
        total += originalSize;
        if (total > maxProjectArchiveBytes || (name === manifestName && originalSize > maxManifestBytes)) throw new ProjectTransferError('too-large');
        return true;
      },
    });
  } catch (error) {
    throw error instanceof ProjectTransferError ? error : new ProjectTransferError('not-an-archive');
  }
  if (!Object.hasOwn(entries, manifestName)) throw new ProjectTransferError('unknown-format');
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(entries[manifestName]), rejectUnsafeJson);
  } catch (error) {
    throw error instanceof ProjectTransferError ? error : new ProjectTransferError('damaged');
  }
  const manifest = readManifest(raw);

  const files = new Map<string, Uint8Array>();
  for (const [entry, maxSize, pdf] of [
    ...manifest.documents.map((d) => [d, MAX_PDF_SIZE, true] as const),
    ...manifest.evidence.map((e) => [e, MAX_EVIDENCE_SIZE, false] as const),
  ]) {
    const bytes = Object.hasOwn(entries, entry.path) ? entries[entry.path] : undefined;
    if (!bytes || bytes.length !== entry.size || sha256(bytes) !== entry.sha256) throw new ProjectTransferError('damaged', entry.path);
    if (bytes.length > maxSize || (pdf && new TextDecoder('latin1').decode(bytes.subarray(0, 4)) !== '%PDF')) throw invalid(entry.path);
    files.set(entry.path, bytes);
  }
  return { manifest, files };
}

// ─── New identity ────────────────────────────────────────────────────────────

/** Accounts of the source installation mean nothing here, or worse, belong to somebody else. Names stay as text. */
const accountFields = new Set(['ownerUserId', 'assessedByUserId', 'deputy']);

/** Copies JSON content with the ids of diagrams, documents and evidence replaced and account references removed. */
export function rewriteReferences<T>(value: T, ids: ReadonlyMap<string, string>): T {
  const visit = (v: unknown): unknown => {
    if (typeof v === 'string') return ids.get(v) ?? v;
    if (Array.isArray(v)) return v.map(visit);
    if (v instanceof Date || !isObject(v)) return v;
    return Object.fromEntries(Object.entries(v).filter(([key]) => !accountFields.has(key)).map(([key, item]) => [ids.get(key) ?? key, visit(item)]));
  };
  return visit(value) as T;
}

/** Drops the file links of measures whose file could not be exported. */
export function dropMissingEvidence(nodes: DiagramNode[], available: ReadonlySet<string>): DiagramNode[] {
  return nodes.map((node) => (node.data.measures?.some(({ evidenceFiles }) => evidenceFiles?.some(({ id }) => !available.has(id))) ? {
    ...node, data: { ...node.data, measures: node.data.measures.map((measure) => (measure.evidenceFiles
      ? { ...measure, evidenceFiles: measure.evidenceFiles.filter(({ id }) => available.has(id)) } : measure)) },
  } : node));
}
