import type { DiagramNode, Risk, Threat } from '@/types';
import { riskPlanningSnapshot } from './bulkRiskPlanning';
import { isDateKey } from './measurePlanning';
import { applyRiskEdit, calcRiskLevel, isRating, preserveScopedRisk, riskEditValues, riskStatuses } from './riskAssessment';
import { hasRiskAcceptance } from './riskPlanning';
import { applyThreatReview, type ThreatReviewChange } from './threatSuggestionReview';

export const riskImportSheetName = 'Risk Import';
export const formulaCell = Symbol('spreadsheet formula');
export const maxRiskImportRows = 500;
export const maxRiskImportFileBytes = 5 * 1024 * 1024;
const maxImportPayloadBytes = 512 * 1024;
export const maxRiskImportCellLength = 400;
export const riskImportColumns = [
  'Component ID', 'Component', 'Threat ID', 'Threat', 'Risk ID',
  'Likelihood', 'Impact', 'Status', 'Owner ID', 'Owner email', 'Review date',
] as const;
type Column = typeof riskImportColumns[number];
type ImportCells = Partial<Record<Column, string>>;
export type RiskImportRow = { line: number; cells: ImportCells; cellTooLong?: boolean; hasFormula?: boolean };
export type RiskImportIssue =
  | 'component-missing' | 'component-ambiguous' | 'threat-missing' | 'threat-ambiguous'
  | 'threat-draft' | 'risk-missing' | 'risk-ambiguous' | 'risk-threat-mismatch' | 'duplicate-target'
  | 'invalid-likelihood' | 'invalid-impact' | 'invalid-status' | 'invalid-owner' | 'invalid-date' | 'cell-too-long' | 'formula-cell';
type Values = Pick<Risk, 'likelihood' | 'impact' | 'status'> & { owner: string; reviewDate: string };
export type RiskImportPreviewRow =
  | { line: number; label: string; issues: RiskImportIssue[] }
  | { line: number; label: string; action: 'create' | 'update' | 'unchanged'; before: Values | null; after: Values; resetsAcceptance: boolean };
type PlannedRow = {
  row: Extract<RiskImportPreviewRow, { action: string }>;
  componentId: string;
  threatId: string;
  threatRevision: number;
  risk: Risk;
  expected: string;
};
type Outcome = { row: Extract<RiskImportPreviewRow, { issues: RiskImportIssue[] }> } | PlannedRow;
type RiskImportAssignee = { id: string; name: string | null; email: string };

export function readRiskImportSheet(sheet: readonly (readonly unknown[])[]) {
  const [header, ...records] = sheet;
  if (!header) return { error: 'invalid-header' } as const;
  const byName = new Map<string, number>();
  for (const [index, cell] of header.entries()) {
    if (typeof cell !== 'string') continue;
    const name = cell.trim().toLowerCase();
    if (byName.has(name) && riskImportColumns.some((column) => column.toLowerCase() === name)) {
      return { error: 'invalid-header' } as const;
    }
    byName.set(name, index);
  }
  const columns = riskImportColumns.flatMap((column) => {
    const index = byName.get(column.toLowerCase());
    return index === undefined ? [] : [{ column, index }];
  });
  const has = (column: Column) => byName.has(column.toLowerCase());
  if ((!has('Component ID') && !has('Component')) || (!has('Threat ID') && !has('Threat') && !has('Risk ID')) ||
      (!has('Likelihood') && !has('Impact') && !has('Status') && !has('Owner ID') && !has('Owner email') && !has('Review date'))) {
    return { error: 'invalid-header' } as const;
  }

  const rows: RiskImportRow[] = [];
  for (const [offset, record] of records.entries()) {
    const cells: ImportCells = {};
    let cellTooLong = false;
    let hasFormula = false;
    for (const { column, index } of columns) {
      const value = record[index];
      if (value === formulaCell) {
        hasFormula = true;
        continue;
      }
      const text = value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10)
        : value == null ? '' : String(value).trim();
      if (text.length > maxRiskImportCellLength) cellTooLong = true;
      else if (text) cells[column] = text;
    }
    if (cellTooLong || hasFormula || Object.keys(cells).length) {
      rows.push({ line: offset + 2, cells, ...(cellTooLong && { cellTooLong }), ...(hasFormula && { hasFormula }) });
    }
    if (rows.length > maxRiskImportRows) return { error: 'too-many-rows' } as const;
  }
  if (!rows.length) return { error: 'empty' } as const;
  if (new TextEncoder().encode(JSON.stringify(rows)).length > maxImportPayloadBytes) return { error: 'too-large' } as const;
  return { rows } as const;
}

export function parseRiskImportRows(input: unknown): RiskImportRow[] | null {
  if (!Array.isArray(input) || !input.length || input.length > maxRiskImportRows) return null;
  let previousLine = 1;
  const rows: RiskImportRow[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') return null;
    const { line, cells, cellTooLong, hasFormula } = entry as Record<string, unknown>;
    if (typeof line !== 'number' || !Number.isInteger(line) || line <= previousLine || line > 1_048_576 ||
        !cells || typeof cells !== 'object' || Array.isArray(cells)) return null;
    const parsed: ImportCells = {};
    for (const column of riskImportColumns) {
      const value = (cells as Record<string, unknown>)[column];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length > maxRiskImportCellLength || value.includes('\0')) return null;
      if (value.trim()) parsed[column] = value.trim();
    }
    rows.push({ line, cells: parsed, ...(cellTooLong === true && { cellTooLong }), ...(hasFormula === true && { hasFormula }) });
    previousLine = line;
  }
  return rows;
}

function values(risk: Risk): Values {
  return {
    likelihood: risk.likelihood, impact: risk.impact, status: risk.status,
    owner: risk.owner || risk.ownerUserId || '', reviewDate: risk.reviewDueOn ?? '',
  };
}

function match<T>(
  entries: T[], id: string | undefined, name: string | undefined, idOf: (entry: T) => string, nameOf: (entry: T) => string,
) {
  if (id) return entries.filter((entry) => idOf(entry) === id);
  if (!name) return [];
  const normalized = name.normalize('NFC').toLowerCase();
  return entries.filter((entry) => nameOf(entry).trim().normalize('NFC').toLowerCase() === normalized);
}

function resolveRisk(nodes: DiagramNode[], { cells, line }: RiskImportRow) {
  const label = [cells.Component || cells['Component ID'], cells.Threat || cells['Threat ID'] || cells['Risk ID']]
    .filter(Boolean).join(' · ');
  function failure(issue: RiskImportIssue) {
    return { line, label, issues: [issue] };
  }
  const components = match(nodes, cells['Component ID'], cells.Component, (node) => node.id, (node) => String(node.data.label ?? ''));
  if (components.length !== 1) return failure(components.length ? 'component-ambiguous' : 'component-missing');
  const [node] = components;
  const risks = node.data.risks ?? [];
  const threats = node.data.threats ?? [];

  if (cells['Risk ID']) {
    const matches = risks.filter(({ id }) => id === cells['Risk ID']);
    if (matches.length !== 1) return failure(matches.length ? 'risk-ambiguous' : 'risk-missing');
    const [risk] = matches;
    if (cells['Threat ID'] && cells['Threat ID'] !== risk.threatId) return failure('risk-threat-mismatch');
    return { node, risk, threatId: risk.threatId, threat: threats.find(({ id }) => id === risk.threatId) };
  }

  const matches = match<Threat>(threats, cells['Threat ID'], cells.Threat, (threat) => threat.id, (threat) => threat.name);
  if (matches.length !== 1) return failure(matches.length ? 'threat-ambiguous' : 'threat-missing');
  const [threat] = matches;
  const existing = risks.filter(({ threatId }) => threatId === threat.id);
  if (existing.length > 1) return failure('risk-ambiguous');
  if (threat.draft && !existing.length) return failure('threat-draft');
  const risk: Risk | undefined = existing.at(0);
  return { node, risk, threat, threatId: threat.id };
}

export function planRiskImport(
  nodes: DiagramNode[], rows: RiskImportRow[], assignees: RiskImportAssignee[],
): { rows: RiskImportPreviewRow[]; changes: PlannedRow[] } {
  const components = nodes.filter(({ type }) => type !== 'boundary' && type !== 'note');
  const members = new Map(assignees.map((member) => [member.id, member]));
  const membersByEmail = new Map<string, RiskImportAssignee[]>();
  for (const member of assignees) {
    const key = member.email.trim().toLowerCase();
    const list = membersByEmail.get(key);
    if (list) list.push(member);
    else membersByEmail.set(key, [member]);
  }
  const outcomes = rows.map((entry): Outcome => {
    if (entry.hasFormula) return { row: { line: entry.line, label: '', issues: ['formula-cell'] } };
    if (entry.cellTooLong) return { row: { line: entry.line, label: '', issues: ['cell-too-long'] } };
    const target = resolveRisk(components, entry);
    if ('issues' in target) return { row: target };
    const { node, risk, threat, threatId } = target;
    const { cells, line } = entry;
    const label = [node.data.label || node.id, threat?.name || threatId].join(' · ');
    const issues: RiskImportIssue[] = [];
    const rating = (cell: string | undefined, previous: number | undefined) =>
      cell ? (/^[1-5]$/.test(cell) ? Number(cell) : NaN) : previous;
    const likelihood = rating(cells.Likelihood, risk?.likelihood);
    const impact = rating(cells.Impact, risk?.impact);
    const status = cells.Status?.toLowerCase() ?? risk?.status ?? 'open';
    const ownerIdCell = cells['Owner ID'];
    const ownerEmailCell = cells['Owner email'];
    let ownerId = ownerIdCell;
    let member = ownerId && ownerId !== '-' ? members.get(ownerId) : undefined;
    let ownerInvalid = Boolean(ownerId && ownerId !== '-' && ownerId !== risk?.ownerUserId && !member);
    if (!ownerId && ownerEmailCell) {
      if (ownerEmailCell === '-') {
        ownerId = '-';
      } else {
        const matches = membersByEmail.get(ownerEmailCell.trim().toLowerCase()) ?? [];
        if (matches.length === 1) {
          member = matches[0];
          ownerId = member.id;
        } else {
          ownerInvalid = true;
        }
      }
    }
    const date = cells['Review date'];
    if (!isRating(likelihood)) issues.push('invalid-likelihood');
    if (!isRating(impact)) issues.push('invalid-impact');
    const validStatus = riskStatuses.find((candidate) => candidate === status);
    if (!validStatus) issues.push('invalid-status');
    if (ownerInvalid) issues.push('invalid-owner');
    if (date && date !== '-' && !isDateKey(date)) issues.push('invalid-date');
    if (!isRating(likelihood) || !isRating(impact) || !validStatus || issues.length) return { row: { line, label, issues } };

    const baseline: Risk = risk ?? { id: '', threatId, likelihood, impact, status: 'open', level: calcRiskLevel(likelihood, impact) };
    const previous = riskEditValues(baseline);
    const owner = ownerId === '-' ? undefined : member ? (member.name || member.email) : baseline.owner;
    const planning = {
      ...previous.planning,
      ownerUserId: ownerId ? ownerId === '-' ? null : ownerId : previous.planning.ownerUserId,
      reviewDueOn: date ? date === '-' ? null : date : previous.planning.reviewDueOn,
    };
    const next = applyRiskEdit(baseline, {
      ...previous, likelihood, impact, status: validStatus, planning,
    }, { assessedBy: '', assessedAt: '' }, owner);
    if (likelihood === baseline.likelihood && impact === baseline.impact) next.level = baseline.level;
    if (!ownerId && baseline.owner && !baseline.ownerUserId) next.owner = baseline.owner;
    // Older risks can have a display owner even though they have no linked member.
    if (ownerId === '-' && next.owner) {
      delete next.owner;
      next.planningRevision = (baseline.planningRevision ?? 0) + 1;
    }
    const expected = risk ? riskPlanningSnapshot(risk) : '';
    const revision = node.data.threatSuggestionReviews?.find(({ threat }) => threat.id === threatId)?.revision ?? 0;
    return {
      componentId: node.id, threatId, threatRevision: revision, risk: next, expected,
      row: {
        line, label,
        action: !risk ? 'create' : riskPlanningSnapshot(next) === expected ? 'unchanged' : 'update',
        before: risk ? values(risk) : null, after: values(next),
        resetsAcceptance: Boolean(risk && hasRiskAcceptance(risk) && !hasRiskAcceptance(next)),
      },
    };
  });

  const keyOf = ({ componentId, threatId, risk }: PlannedRow) => JSON.stringify([componentId, risk.id ? 'risk' : 'threat', risk.id || threatId]);
  const counts = new Map<string, number>();
  for (const outcome of outcomes) {
    if ('componentId' in outcome) {
      const key = keyOf(outcome);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const unique = outcomes.map((outcome): Outcome => {
    if (!('componentId' in outcome) || counts.get(keyOf(outcome)) === 1) return outcome;
    const { line, label } = outcome.row;
    return { row: { line, label, issues: ['duplicate-target'] } };
  });
  return { rows: unique.map(({ row }) => row), changes: unique.filter((entry): entry is PlannedRow => 'componentId' in entry) };
}

export type ImportedRiskChange =
  | { componentId: string; risk: Risk }
  | { componentId: string; review: ThreatReviewChange };

export function applyImportedRisks(nodes: DiagramNode[], changes: ImportedRiskChange[]): DiagramNode[] {
  const grouped = new Map<string, ImportedRiskChange[]>();
  for (const change of changes) {
    const current = grouped.get(change.componentId);
    if (current) current.push(change);
    else grouped.set(change.componentId, [change]);
  }
  return nodes.map((node) => {
    const changes = grouped.get(node.id);
    if (!changes) return node;
    const data = changes.reduce((data, change) => {
      if ('review' in change) return applyThreatReview(data, change.review);
      return {
        ...data,
        risks: data.risks?.map((risk) => risk.id === change.risk.id ? preserveScopedRisk(change.risk, risk) : risk),
      };
    }, node.data);
    return { ...node, data };
  });
}
