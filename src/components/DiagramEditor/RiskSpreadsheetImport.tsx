'use client';

import { useState } from 'react';
import { importRiskSpreadsheet } from '@/actions/riskSpreadsheet';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { useRiskSpreadsheetT } from '@/i18n/riskSpreadsheet';
import { useDiagramStore } from '@/store/diagramStore';
import { downloadAssessmentXlsx, readRiskImportWorkbook } from '@/utils/assessmentXlsx';
import { maxRiskImportFileBytes, maxRiskImportRows, type RiskImportPreviewRow, type RiskImportRow } from '@/utils/riskSpreadsheet';

type Preview = { rows: RiskImportPreviewRow[]; token: string | null };
type Values = Extract<RiskImportPreviewRow, { action: string }>['after'];
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm hover:bg-[#eeeae4] disabled:opacity-50';

export function RiskSpreadsheetImport({ diagramId, versionId, onClose }: {
  diagramId: string;
  versionId: string;
  onClose: () => void;
}) {
  const t = useRiskSpreadsheetT();
  const assessment = useRiskAssessmentT();
  const [rows, setRows] = useState<RiskImportRow[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState<'checking' | 'saving' | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const count = preview?.rows.filter((row) => 'action' in row && row.action !== 'unchanged').length ?? 0;
  const errors = preview?.rows.filter((row) => 'issues' in row).length ?? 0;

  async function check(entries: RiskImportRow[]) {
    const result = await importRiskSpreadsheet({ diagramId, versionId, rows: entries });
    if (result.status === 'preview') {
      setPreview(result);
      if (result.rows.every((row) => 'action' in row && row.action === 'unchanged')) {
        setMessage({ text: t.noChanges, error: false });
      }
    } else if (result.status !== 'saved') setMessage({ text: t[result.status], error: true });
  }

  async function openWorkbook(file: File) {
    setRows([]);
    setPreview(null);
    setMessage(null);
    if (!/\.xlsx$/i.test(file.name)) {
      setMessage({ text: t.fileType, error: true });
      return;
    }
    if (file.size > maxRiskImportFileBytes) {
      setMessage({ text: t['too-large'], error: true });
      return;
    }
    setPending('checking');
    try {
      const result = await readRiskImportWorkbook(file);
      if (result.error) {
        setMessage({ text: t[result.error], error: true });
        return;
      }
      setRows(result.rows);
      await check(result.rows);
    } catch {
      setMessage({ text: t.readFailed, error: true });
    } finally {
      setPending(null);
    }
  }

  async function recheck() {
    setPending('checking');
    setPreview(null);
    setMessage(null);
    try {
      await check(rows);
    } catch {
      setMessage({ text: t.readFailed, error: true });
    } finally {
      setPending(null);
    }
  }

  async function apply() {
    if (!preview?.token || pending) return;
    setPending('saving');
    setMessage(null);
    try {
      const result = await importRiskSpreadsheet({ diagramId, versionId, rows, token: preview.token });
      if (result.status === 'saved') {
        const store = useDiagramStore.getState();
        if (store.diagramId === diagramId) store.applyRiskImport(result.changes);
        setPreview(null);
        setRows([]);
        setMessage({ text: t.saved(result.changes.length), error: false });
      } else if (result.status !== 'preview') {
        setPreview({ ...preview, token: null });
        setMessage({ text: t[result.status], error: true });
      }
    } catch {
      setPreview({ ...preview, token: null });
      setMessage({ text: t.failed, error: true });
    } finally {
      setPending(null);
    }
  }

  function showValues(values: Values | null) {
    if (!values) return '—';
    return [
      `${values.likelihood} × ${values.impact}`, assessment.status[values.status],
      values.owner || assessment.filters.unassigned, values.reviewDate || '—',
    ].join(' · ');
  }

  return (
    <section aria-label={t.title} className="mb-4 space-y-3 rounded-lg border border-[#ded9cf] bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{t.title}</h2>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => {
            void downloadAssessmentXlsx('risk-import.xlsx').catch(() => setMessage({ text: t.exportFailed, error: true }));
          }}>{t.template}</button>
          <button type="button" className={button} disabled={Boolean(pending)} onClick={onClose}>{assessment.cancel}</button>
        </div>
      </div>
      <p>{t.instructions(maxRiskImportRows)}</p>
      <details className="text-[#605853]">
        <summary className="cursor-pointer font-medium">{assessment.columns.component} · {assessment.columns.threat} · {assessment.columns.rating}</summary>
        <p className="mt-1">{t.mapping}</p>
        <p className="mt-1">{t.values}</p>
        <p className="mt-1">{t.dates}</p>
      </details>
      <label className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{t.file}</span>
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={Boolean(pending)} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void openWorkbook(file);
          }} />
      </label>
      {pending && <p role="status">{t[pending]}</p>}
      {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-red-700' : 'text-green-800'}>{message.text}</p>}
      {preview && (
        <>
          {errors > 0 && <p role="alert" className="text-red-700">{t.errors(errors)}</p>}
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-[#f4f1ec]">
                <tr>{[t.row, t.risk, t.current, t.proposed, t.result].map((heading) => (
                  <th key={heading} scope="col" className="px-2 py-1.5">{heading}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-[#eeeae4]">
                {preview.rows.map((row) => (
                  <tr key={row.line}>
                    <th scope="row" className="px-2 py-1.5 font-normal tabular-nums">{row.line}</th>
                    <td className="px-2 py-1.5">{row.label || '—'}</td>
                    {'issues' in row ? <td colSpan={3} className="px-2 py-1.5 text-red-700">{row.issues.map((issue) => t.issues[issue]).join(' ')}</td> : (
                      <>
                        <td className="px-2 py-1.5">{showValues(row.before)}</td>
                        <td className="px-2 py-1.5">{showValues(row.after)}</td>
                        <td className="px-2 py-1.5">{t[row.action]} {row.resetsAcceptance && <span className="text-amber-900">{t.acceptance}</span>}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            {preview.token && <button type="button" className={button} disabled={Boolean(pending)} onClick={() => void apply()}>{t.confirm(count)}</button>}
            {!preview.token && message?.error && !errors &&
              <button type="button" className={button} disabled={Boolean(pending)} onClick={() => void recheck()}>{t.checkAgain}</button>}
          </div>
        </>
      )}
    </section>
  );
}
