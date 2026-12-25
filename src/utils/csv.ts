import type { Lang } from '@/store/languageStore';

function csvCell(value: string) {
  // Spreadsheet clients can interpret quoted cells as formulas. Keep those values as text.
  const asText = /^[\t\r\n]/.test(value) || /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(value);
  return `"${(asText ? "'" + value : value).replace(/"/g, '""')}"`;
}

export function formatCsv(columns: readonly string[], records: readonly (readonly string[])[], language: Lang): string {
  const separator = language === 'de' ? ';' : ',';
  return '\uFEFF' + [columns, ...records].map((record) => record.map(csvCell).join(separator)).join('\r\n') + '\r\n';
}

export function downloadCsv(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
