'use client';

import { useState } from 'react';
import { Archive } from 'lucide-react';
import { getReleaseDossier, listDossierReleases } from '@/actions/releaseDossier';
import { useArchiveDownload } from '@/hooks/useArchiveDownload';
import { useReleaseDossierT } from '@/i18n/releaseDossier';
import { MAX_BUNDLE_EVIDENCE_MIB } from '@/utils/releaseArchive';

type Releases = Awaited<ReturnType<typeof listDossierReleases>>;

export function ReleaseDossierPanel({ projectId }: { projectId: string }) {
  const { t, lang } = useReleaseDossierT();
  const [versions, setVersions] = useState<Releases | 'loading' | 'failed' | null>(null);
  const [versionId, setVersionId] = useState('');
  const { downloading: busy, progress, error, unavailable: missing, resetFeedback, run } = useArchiveDownload();

  async function loadVersions() {
    setVersions('loading');
    try {
      const releases = await listDossierReleases(projectId);
      setVersions(releases);
      setVersionId(releases[0]?.id ?? '');
    } catch { setVersions('failed'); }
  }

  function download() {
    if (!versionId) return;
    void run(async ({ signal, onProgress }) => {
      const [dossier, { buildDossierArchive }] = await Promise.all([getReleaseDossier(projectId, versionId), import('@/utils/releaseDossier')]);
      signal.throwIfAborted();
      const result = await buildDossierArchive(dossier, t, lang, signal, onProgress);
      const product = (dossier.documentation?.facts.productName ?? dossier.projectId).replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60);
      return { ...result, filename: `CRA-${product}-v${dossier.release.number}.zip` };
    });
  }

  return (
    <details className="rounded-xl border border-[#e5e1d8] bg-white px-4 py-3" onToggle={(event) => {
      if (event.currentTarget.open && versions === null) void loadVersions();
    }}>
      <summary className="cursor-pointer text-sm font-semibold text-[#1a1714]">{t.title}</summary>
      <p className="mt-2 text-sm text-[#6b6460]">{t.intro}</p>
      {versions === 'loading' && <p role="status" className="mt-2 text-sm">{t.loading}</p>}
      {versions === 'failed' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-red-700">{t.failed}</p>
          <button type="button" className="text-indigo-700 underline" onClick={loadVersions}>{t.retry}</button>
        </div>
      )}
      {Array.isArray(versions) && (versions.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 max-w-full gap-1 text-xs font-medium text-[#6b6460]">
            {t.version}
            <select className="max-w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-2 text-sm text-[#1a1714] sm:max-w-xs"
              value={versionId} disabled={busy} onChange={(event) => { setVersionId(event.target.value); resetFeedback(); }}>
              {versions.map(({ id, number, label }) => <option key={id} value={id}>{t.release(number, label)}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy} onClick={download} className="flex items-center gap-2 rounded-md bg-[#1a1714] px-3 py-2 text-sm text-white hover:bg-[#3d3a36] disabled:opacity-50">
            <Archive size={16} aria-hidden="true" />{t.download}
          </button>
        </div>
      ) : <p className="mt-2 text-sm text-[#6b6460]">{t.noReleases}</p>)}
      {busy && <p role="status" className="mt-2 text-sm">{progress ? t.filesProgress(progress.processed, progress.total) : t.preparing}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">
        {error === 'size' ? t.tooLarge(MAX_BUNDLE_EVIDENCE_MIB) : error === 'count' ? t.tooMany : t.failed}
      </p>}
      {missing > 0 && <p role="status" className="mt-2 text-sm text-amber-900">{t.unavailableFiles(missing)}</p>}
    </details>
  );
}
