import type { Lang } from '@/store/languageStore';
import { downloadBlob } from './download';

function csvCell(value: string) {
  // Spreadsheet clients can interpret quoted cells as formulas. Keep those values as text.
  const asText = /^[\t\r\n]/.test(value) || /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(value);
  return `"${(asText ? "'" + value : value).replace(/"/g, '""')}"`;
}

export function filenameSlug(value: string, fallback: string): string {
  return value.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72) || fallback;
}

export function formatCsv(columns: readonly string[], records: readonly (readonly string[])[], language: Lang): string {
  const separator = language === 'de' ? ';' : ',';
  return '\uFEFF' + [columns, ...records].map((record) => record.map(csvCell).join(separator)).join('\r\n') + '\r\n';
}

export function downloadCsv(csv: string, filename: string) {
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
}
