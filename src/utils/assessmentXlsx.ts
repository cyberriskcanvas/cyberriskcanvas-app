import { unzipSync } from 'fflate';
import type { Row, Sheet, FileContent } from 'write-excel-file/browser';
import type { Risk } from '@/types';
import { formulaCell, maxRiskImportCellLength, readRiskImportSheet, riskImportColumns, riskImportSheetName } from './riskSpreadsheet';

const maxZipEntryBytes = 8 * 1024 * 1024;
const maxZipTotalBytes = 20 * 1024 * 1024;
const exportImportColumns = riskImportColumns.filter((column) => column !== 'Owner email');

type RiskExport = Risk & { componentId: string; componentLabel: string; threatName?: string };
type SheetData = { columns: readonly string[]; records: readonly (readonly (string | number)[])[] };

function workbookSheet(name: string, { columns, records }: SheetData): Sheet<FileContent> {
  const header: Row = columns.map((value) => ({ value, type: String, fontWeight: 'bold', backgroundColor: '#E8EDF4' }));
  return {
    sheet: name,
    data: [header, ...records.map((record): Row => record.map((value) => typeof value === 'string'
      ? { value, type: String, wrap: true } : { value, type: Number }))],
    columns: columns.map((column) => ({ width: Math.max(20, Math.min(42, column.length + 4)) })),
    stickyRowsCount: 1,
    ...(records.length > 0 && {
      autoFilter: { from: { row: 1, column: 1 }, to: { row: records.length + 1, column: columns.length } },
    }),
  };
}

export async function downloadAssessmentXlsx(filename: string, data?: SheetData, risks?: RiskExport[]) {
  const { default: write } = await import('write-excel-file/browser');
  const sheets: Sheet<FileContent>[] = [];
  if (data) sheets.push(workbookSheet('Assessment', data));
  if (risks || !data) {
    sheets.push(workbookSheet(riskImportSheetName, {
      columns: exportImportColumns,
      records: (risks ?? []).map((risk) => [
        risk.componentId, risk.componentLabel.slice(0, maxRiskImportCellLength),
        risk.threatId, (risk.threatName ?? '').slice(0, maxRiskImportCellLength), risk.id,
        risk.likelihood, risk.impact, risk.status, risk.ownerUserId ?? '', risk.reviewDueOn ?? '',
      ]),
    }));
  }
  await write(sheets).toFile(filename);
}

export async function readRiskImportWorkbook(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let totalUncompressed = 0;
  let exceeded = false;
  const entries = unzipSync(bytes, {
    filter: (info) => {
      totalUncompressed += info.originalSize;
      if (info.originalSize > maxZipEntryBytes || totalUncompressed > maxZipTotalBytes) {
        exceeded = true;
        return false;
      }
      return info.name.toLowerCase().endsWith('.xml');
    },
  });
  if (exceeded) return { error: 'too-large' } as const;
  const decoder = new TextDecoder();
  for (const content of Object.values(entries)) {
    if (content.byteLength > maxZipEntryBytes) return { error: 'too-large' } as const;
    if (/<!DOCTYPE/i.test(decoder.decode(content.subarray(0, 4096)))) throw new Error('Unsafe XML');
  }
  const { readSheet, SheetNotFoundError } = await import('read-excel-file/browser');
  const options = { detailed: true } as const;
  const cells = await readSheet(file, riskImportSheetName, options).catch((error: unknown) => {
    if (error instanceof SheetNotFoundError) return readSheet(file, 1, options);
    throw error;
  });
  return readRiskImportSheet(cells.map((row) => row.map((cell) => cell?.formula != null ? formulaCell : cell?.value)));
}
