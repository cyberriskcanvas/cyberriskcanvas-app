import type { Content } from 'pdfmake/interfaces';
import type { useMeasurePlanningT } from '@/i18n/measurePlanning';
import type { useVerificationT } from '@/i18n/verification';
import type { Lang } from '@/store/languageStore';
import type { MeasureExportRow } from './measureExport';
import { BRAND, dataTable, pdfDocument } from './pdf';

type MeasureLabels = ReturnType<typeof useMeasurePlanningT>['t'];
type VerificationLabels = ReturnType<typeof useVerificationT>;

export type MeasureRelease = {
  projectName: string;
  number: number;
  label: string;
  frozenAt: Date | null;
  diagramNamesMissing: boolean;
};

export function measureReleaseDocument(
  release: MeasureRelease,
  rows: readonly MeasureExportRow[],
  language: Lang,
  t: MeasureLabels,
  verification: VerificationLabels,
) {
  const { projectName, number, label, frozenAt, diagramNamesMissing } = release;
  const date = frozenAt && new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium', timeZone: 'UTC',
  }).format(frozenAt);
  const releaseLabel = t.archive.release(number, label);
  const content: Content[] = [
    { text: t.archive.pdf.title, fontSize: 22, bold: true, color: BRAND, margin: [0, 0, 0, 8] },
    { text: projectName, fontSize: 15, bold: true, margin: [0, 0, 0, 4] },
    { text: releaseLabel, bold: true, margin: [0, 0, 0, 2] },
    { text: date ? t.archive.pdf.releasedOn(date) : t.archive.pdf.releaseDateUnknown, margin: [0, 0, 0, 12] },
    { text: t.archive.pdf.total(rows.length), fontSize: 9, margin: [0, 0, 0, 8] },
  ];
  if (rows.some((row) => row.verification === 'unknown')) {
    content.push({ text: t.archive.missingCi, color: '#92400e', fontSize: 9, margin: [0, 0, 0, 6] });
  }
  if (diagramNamesMissing && rows.length > 0) {
    content.push({ text: t.archive.pdf.legacyNames, color: '#92400e', fontSize: 9, margin: [0, 0, 0, 6] });
  }
  if (rows.length === 0) {
    content.push({ text: t.archive.pdf.empty, fontSize: 10 });
  } else {
    const tableRows = rows.map((row) => [
      row.title, `${row.diagramName}\n${row.componentLabel}`, row.owner || t.unassigned,
      row.dueDate ?? '–', t.statuses[row.status], verification.statuses[row.verification],
    ]);
    // Keep ordinary rows together while allowing exceptionally long imported text to span pages.
    const allowRowBreaks = tableRows.some((row) => row.some((cell) => cell.length > 240 || cell.split('\n').length > 20));
    content.push(dataTable(
      [t.measure, t.archive.pdf.location, t.owner, t.dueDate, t.status, verification.title],
      tableRows,
      { fontSize: 8.5, widths: { 1: 30, 2: 22, 3: 19, 4: 22, 5: 31 }, padding: 2.5, allowRowBreaks },
    ));
  }

  return pdfDocument(content, {
    info: { title: `${projectName} · ${releaseLabel} · ${t.archive.pdf.title}`, author: 'CyberRisk Canvas' },
    footer: (page, pages) => ({
      columns: [{ text: `CyberRisk Canvas · v${number}` }, { text: t.archive.pdf.page(page, pages), alignment: 'right' }],
      margin: [40, 10, 40, 0],
      fontSize: 8,
      color: '#52525b',
    }),
  });
}
