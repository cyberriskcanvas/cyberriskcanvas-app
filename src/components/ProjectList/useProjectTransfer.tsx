'use client';

import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useProjectTransferT } from '@/i18n/projectTransfer';
import { maxProjectArchiveBytes, readTransferError, type ProjectImportResult, type ProjectTransferErrorCode } from '@/utils/projectTransfer';

type State =
  | { kind: 'busy'; action: 'exporting' | 'importing' }
  | { kind: 'exported' }
  | { kind: 'imported'; result: ProjectImportResult }
  | { kind: 'error'; code: ProjectTransferErrorCode };

async function errorCode(response: Response): Promise<ProjectTransferErrorCode> {
  const body = await response.json().catch(() => null) as { error?: unknown } | null;
  return response.status === 413 ? 'too-large' : readTransferError(body?.error);
}

/** Export and import of whole products from the product list: actions, the hidden file input and the status message. */
export function useProjectTransfer(onImported: () => void): {
  busy: boolean; exportProject: (id: string) => void; chooseImport: () => void; status: ReactNode;
} {
  const t = useProjectTransferT();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State | null>(null);
  const busy = state?.kind === 'busy';

  async function run(action: 'exporting' | 'importing', work: () => Promise<State>) {
    if (busy) return;
    setState({ kind: 'busy', action });
    try {
      setState(await work());
    } catch {
      setState({ kind: 'error', code: 'failed' });
    }
  }

  const exportProject = (id: string) => void run('exporting', async () => {
    const response = await fetch(`/api/projects/${encodeURIComponent(id)}/export`, { cache: 'no-store' });
    if (!response.ok) return { kind: 'error', code: await errorCode(response) };
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'project.crc-project.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { kind: 'exported' };
  });

  const importFile = (file: File) => void run('importing', async () => {
    if (file.size > maxProjectArchiveBytes) return { kind: 'error', code: 'too-large' };
    const response = await fetch('/api/projects/import', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file });
    if (!response.ok) return { kind: 'error', code: await errorCode(response) };
    const result = await response.json() as ProjectImportResult;
    onImported();
    return { kind: 'imported', result };
  });

  const status = (
    <>
      <input ref={input} type="file" accept=".zip,application/zip" aria-label={t.import} className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) importFile(file);
      }} />
      {state?.kind === 'busy' && (
        <div role="status" className="mb-6 flex items-center gap-3 rounded-xl border border-[#e5e1d8] bg-white px-5 py-4 text-sm text-[#6b6460]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1e293b] border-t-transparent" />
          {t[state.action]}
        </div>
      )}
      {state && state.kind !== 'busy' && (
        <div role={state.kind === 'error' ? 'alert' : 'status'}
          className={`mb-6 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${state.kind === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#e5e1d8] bg-white text-[#3d3a36]'}`}>
          {state.kind === 'error' ? <AlertCircle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-green-700" />}
          <div className="min-w-0 flex-1 space-y-1">
            {state.kind === 'error' && <p>{t.errors[state.code]}</p>}
            {state.kind === 'imported' && (
              <p className="font-medium">
                {t.imported(state.result.name)}{' '}
                {state.result.diagramId && <Link href={`/diagram/${state.result.diagramId}`} className="underline">{t.open}</Link>}
              </p>
            )}
            {state.kind !== 'error' && <p>{t.scope}</p>}
            {state.kind === 'imported' && state.result.missingFiles.length > 0 && <p className="text-amber-900">{t.missing(state.result.missingFiles)}</p>}
          </div>
          <button type="button" aria-label={t.close} onClick={() => setState(null)} className="shrink-0"><X size={14} /></button>
        </div>
      )}
    </>
  );

  return { busy, exportProject, chooseImport: () => input.current?.click(), status };
}
