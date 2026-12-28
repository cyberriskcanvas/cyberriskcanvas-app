import type { Row, Sheet, FileContent } from 'write-excel-file/browser';
import type { Risk } from '@/types';
import { formulaCell, maxRiskImportCellLength, readRiskImportSheet, riskImportColumns, riskImportSheetName } from './riskSpreadsheet';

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
      columns: riskImportColumns,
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
  const { readSheet, SheetNotFoundError } = await import('read-excel-file/browser');
  const options = { detailed: true } as const;
  const cells = await readSheet(file, riskImportSheetName, options).catch((error: unknown) => {
    if (error instanceof SheetNotFoundError) return readSheet(file, 1, options);
    throw error;
  });
  return readRiskImportSheet(cells.map((row) => row.map((cell) => cell?.formula != null ? formulaCell : cell?.value)));
}
