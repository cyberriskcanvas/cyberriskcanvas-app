'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, AlertCircle } from 'lucide-react';
import { SbomUpload } from './SbomUpload';
import { VulnerabilityTable } from './VulnerabilityTable';
import { CiPanel } from './CiPanel';
import { ComponentTable } from './ComponentTable';
import { PolicyViolations } from './PolicyViolations';
import { TrendChart } from '@/components/Security/TrendChart';
import type { SbomMeta, Vulnerability, VulnUpdate } from './types';
import { useOperationsT } from '@/i18n/operations';
import { useSbomArchitectureT } from '@/i18n/sbomArchitecture';
import { getSbomArchitecture } from '@/actions/sbomArchitecture';
import { formatSbomDeploymentKey, indexSbomLocations, type SbomArchitectureComponent } from '@/utils/sbomArchitecture';
import { SbomLinksDialog, type SbomLinkPackage } from './SbomLinksDialog';

interface Props {
  projectId: string;
  versionId: string;
  canEdit: boolean;
}

export function OperationsView({ projectId, versionId, canEdit }: Props) {
  const { t } = useOperationsT();
  const architectureT = useSbomArchitectureT();
  const [sbom, setSbom] = useState<SbomMeta | null>(null);
  const [vulns, setVulns] = useState<Vulnerability[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [versions, setVersions] = useState<Array<{ number: number; label: string; status: string }>>([]);
  const [selected, setSelected] = useState<number | null>(null); // null = the active version
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [shownVersion, setShownVersion] = useState<{ id: string; number: number } | null>(null);
  const [architecture, setArchitecture] = useState<Awaited<ReturnType<typeof getSbomArchitecture>>>(null);
  const [architectureError, setArchitectureError] = useState(false);
  const [editingLinks, setEditingLinks] = useState<SbomLinkPackage | null>(null);

  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    setLoadError(null);
    setSbom(null);
    setVulns([]);
    setShownVersion(null);
    setEditingLinks(null);
    fetch(`/api/projects/${projectId}/vulnerabilities${selected === null ? '' : `?version=${selected}`}`, { signal: request.signal })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? t.loadError);
        if (request.signal.aborted) return;
        setSbom(data.sbom ?? null);
        setVulns(Array.isArray(data.vulnerabilities) ? data.vulnerabilities : []);
        setShownVersion(data.version ?? null);
      })
      .catch((err: unknown) => {
        if (!request.signal.aborted) setLoadError(err instanceof Error ? err.message : t.loadError);
      })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [projectId, versionId, selected, refresh, t.loadError]);
  useEffect(() => {
    fetch(`/api/projects/${projectId}/versions`).then((r) => (r.ok ? r.json() : [])).then(setVersions).catch(() => setVersions([]));
  }, [projectId, versionId]);
  const frozen = selected !== null;

  function handleUploaded(_newSbom: SbomMeta, _vulnCount: number) {
    setRefresh((value) => value + 1);
  }

  useEffect(() => {
    let ignore = false;
    setArchitecture(null);
    setArchitectureError(false);
    if (!shownVersion || !sbom) return;
    getSbomArchitecture(projectId, shownVersion.id)
      .then((result) => {
        if (ignore) return;
        if (!result) setArchitectureError(true);
        else setArchitecture(result);
      })
      .catch(() => { if (!ignore) setArchitectureError(true); });
    return () => { ignore = true; };
  }, [projectId, shownVersion, sbom]);

  const selectedArchitecture = architecture?.versionId === shownVersion?.id ? architecture : null;
  const locations = useMemo(() => selectedArchitecture?.snapshotAvailable ? indexSbomLocations(selectedArchitecture.components) : undefined, [selectedArchitecture]);
  const liveLocations = !frozen && selectedArchitecture?.editable === true;
  const editLinks = liveLocations && canEdit ? setEditingLinks : undefined;
  const missingKeys = architecture?.missingKeys.filter((key) => locations?.has(key)) ?? [];

  function handleLinksSaved(component: SbomArchitectureComponent, keys: string[]) {
    setArchitecture((current) => current && ({
      ...current,
      components: current.components.map((entry) => entry.diagramId === component.diagramId && entry.componentId === component.componentId
        ? { ...entry, keys } : entry),
    }));
  }

  function handleVulnUpdated(updated: VulnUpdate) {
    setVulns((prev) =>
      prev.map((v) =>
        v.id === updated.id ? { ...v, ...updated } : v,
      ),
    );
  }

  async function handleExport() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/csaf`);
      if (!res.ok) {
        const data = await res.json();
        setExportError(data.error ?? t.exportFailed);
        return;
      }
      const data = await res.json() as { vex: unknown; csaf: unknown; projectName: string };

      // Download VEX file
      const vexBlob = new Blob([JSON.stringify(data.vex, null, 2)], { type: 'application/json' });
      const vexUrl = URL.createObjectURL(vexBlob);
      const vexA = document.createElement('a');
      vexA.href = vexUrl;
      vexA.download = `${data.projectName.replace(/[^a-z0-9]+/gi, '-')}-vex.json`;
      vexA.click();
      URL.revokeObjectURL(vexUrl);

      // Download CSAF file (slight delay to avoid browser blocking)
      await new Promise((resolve) => setTimeout(resolve, 300));
      const csafBlob = new Blob([JSON.stringify(data.csaf, null, 2)], { type: 'application/json' });
      const csafUrl = URL.createObjectURL(csafBlob);
      const csafA = document.createElement('a');
      csafA.href = csafUrl;
      csafA.download = `${data.projectName.replace(/[^a-z0-9]+/gi, '-')}-csaf.json`;
      csafA.click();
      URL.revokeObjectURL(csafUrl);
    } catch {
      setExportError(t.exportNetwork);
    } finally {
      setExporting(false);
    }
  }

  const counted = vulns.filter((v) => !v.suppressed);
  const criticalCount = counted.filter((v) => v.severity === 'CRITICAL').length;
  const highCount = counted.filter((v) => v.severity === 'HIGH').length;
  const openCount = counted.filter((v) => v.status === 'open').length;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#faf9f7]">
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 w-full">
        {/* Header row */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#1a1714]">{t.title}</h2>
            <p className="text-sm text-[#6b6460]">
              {t.subtitle}
            </p>
          </div>
          {versions.length > 1 && (
            <select
              aria-label={t.version.current}
              value={selected ?? ''}
              onChange={(e) => {
                setArchitecture(null);
                setEditingLinks(null);
                setSelected(e.target.value === '' ? null : Number(e.target.value));
              }}
              className="shrink-0 rounded-lg border border-[#d4cfc8] bg-white px-2 py-2 text-sm text-[#3d3a36]"
            >
              <option value="">{t.version.current}</option>
              {versions.filter((v) => v.status === 'frozen').map((v) => (
                <option key={v.number} value={v.number}>{t.version.frozen(v.number, v.label)}</option>
              ))}
            </select>
          )}
          <button
            onClick={handleExport}
            disabled={exporting || vulns.length === 0}
            className="flex shrink-0 items-center gap-2 rounded-lg bg-[#1a1714] px-3 py-2 text-sm font-medium text-white hover:bg-[#3d3a36] disabled:opacity-40"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {t.export}
          </button>
        </div>

        {exportError && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {exportError}
          </div>
        )}

        {/* Stats */}
        {vulns.length > 0 && (
          <div className="grid grid-cols-4 lg:grid-cols-8 gap-3">
            {[
              { label: t.stats.total, value: counted.length, color: 'text-[#1a1714]' },
              { label: t.stats.critical, value: criticalCount, color: 'text-red-600' },
              { label: t.stats.high, value: highCount, color: 'text-orange-600' },
              { label: t.stats.open, value: openCount, color: 'text-[#6b6460]' },
            ].map((s) => (
              <div key={s.label} className="rounded-lg border border-[#e5e1d8] bg-white px-4 py-3">
                <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-xs text-[#9b9590]">{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {vulns.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#9b9590]">{t.sections.trend}</h3>
            <TrendChart projectId={projectId} labels={{ critical: t.stats.critical, high: t.stats.high, medium: t.stats.medium, low: t.stats.low }} empty={t.trendEmpty} refreshKey={`${vulns.length}-${openCount}`} />
          </section>
        )}

        {/* CI/CD: pipeline evidence + release gate */}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#9b9590]">{t.sections.ci}</h3>
          <CiPanel projectId={projectId} refreshKey={`${vulns.length}-${openCount}`} />
        </section>

        {/* SBOM Upload */}
        {!frozen && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#9b9590]">{t.sections.sbom}</h3>
            <SbomUpload projectId={projectId} currentSbom={sbom} onUploaded={handleUploaded} />
          </section>
        )}

        <PolicyViolations projectId={projectId} version={selected} refreshKey={`${sbom?.id ?? ''}-${vulns.length}`} />

        {architectureError && (
          <div className="flex items-center gap-2 text-sm text-red-700">
            <p role="alert">{architectureT.unknown}</p>
            <button type="button" onClick={() => setRefresh((value) => value + 1)} className="underline">{architectureT.retry}</button>
          </div>
        )}
        {architecture && !architecture.snapshotAvailable && <p className="text-sm text-[#6b6460]">{architectureT.noSnapshot}</p>}
        {missingKeys.length > 0 && liveLocations && (
          <details className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <summary className="cursor-pointer font-medium">{architectureT.stale(missingKeys.length)}</summary>
            <p className="mt-2 text-xs">{architectureT.staleDescription}</p>
            <ul className="mt-2 space-y-2">
              {missingKeys.map((key) => (
                <li key={key} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all font-mono text-xs">{formatSbomDeploymentKey(key)}</span>
                  {editLinks && <button type="button" onClick={() => editLinks({ key, name: formatSbomDeploymentKey(key), missing: true })}
                    aria-label={architectureT.editPackage(formatSbomDeploymentKey(key))} className="text-xs font-medium underline">
                    {architectureT.edit}
                  </button>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {sbom && shownVersion && (
          <ComponentTable key={shownVersion.id} projectId={projectId} version={shownVersion.number}
            refreshKey={sbom.id} locations={locations} showLiveLocations={liveLocations} onEditLinks={editLinks} />
        )}

        {/* Vulnerability Table */}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#9b9590]">
            {t.sections.vulns}
          </h3>
          {loading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-[#9b9590]">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t.loading}
            </div>
          ) : loadError ? (
            <div className="flex items-center gap-2 text-sm text-red-600">
              <AlertCircle className="h-4 w-4" />
              {loadError}
            </div>
          ) : (
            <VulnerabilityTable
              projectId={projectId}
              vulnerabilities={vulns}
              onUpdated={handleVulnUpdated}
              locations={locations}
              showLiveLocations={liveLocations}
            />
          )}
        </section>
      </div>
      {editingLinks && architecture && editLinks && (
        <SbomLinksDialog entry={editingLinks} versionId={architecture.versionId} components={architecture.components}
          onClose={() => setEditingLinks(null)} onSaved={handleLinksSaved} />
      )}
    </div>
  );
}
