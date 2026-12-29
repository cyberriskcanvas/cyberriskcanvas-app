'use client';

import { usePanelsT } from '@/i18n/panels';
import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  FileText,
  RefreshCw,
  Shield,
  Download,
  ChevronDown,
  FileSpreadsheet,
  Code,
  Sparkles,
  Key,
} from 'lucide-react';
import { aggregateDiagram, countDrafts, hasTemplateThreats } from '@/utils/aggregateDiagram';
import type { CraChecklist } from '@/lib/craChecklist';
import type { OperatingProfile } from '@/lib/protectionProfile';
import { applyDismissals, checkModel } from '@/utils/modelCheck';
import type { AnnexViiRow } from '@/utils/docGenerators';
import { exportPdf } from '@/features/ui';
import { SummaryCards } from '@/components/Dashboard/SummaryCards';
import { RiskHeatmap } from '@/components/Dashboard/RiskHeatmap';
import { ThreatsBreakdown } from '@/components/Dashboard/ThreatsBreakdown';
import { ComplianceOverview } from '@/components/Dashboard/ComplianceOverview';
import { IecZoneGaps } from '@/components/Dashboard/IecZoneGaps';
import { IecConduitGaps } from '@/components/Dashboard/IecConduitGaps';
import { IecSecurityLevels } from '@/components/Dashboard/IecSecurityLevels';
import { ProductMeasuresPanel } from '@/components/Dashboard/ProductMeasuresPanel';
import { TraceabilityMatrix } from '@/components/Dashboard/TraceabilityMatrix';
import { TraceabilityGaps } from '@/components/Dashboard/TraceabilityGaps';
import { RiskTreatmentPanel } from '@/components/Dashboard/RiskTreatmentPanel';
import { RiskAssessmentHistory } from '@/components/DiagramEditor/RiskAssessmentHistory';
import { RiskDecisionEvidencePanel } from '@/components/Dashboard/RiskDecisionEvidencePanel';
import { ReleaseImpactPanel } from '@/components/Versioning/ReleaseImpactPanel';
import { VersionComparisonPanel } from '@/components/Versioning/VersionComparisonPanel';
import { useVersionComparisonT } from '@/i18n/versionComparison';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import type { CiLatest } from '@/lib/ciTestStatus';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import type { RequirementVerificationData } from '@/utils/requirementVerification';
import { NextSteps } from '@/components/Dashboard/NextSteps';
import { CRAReadinessPanel } from '@/components/Dashboard/CRAReadinessPanel';
import { MultiStandardMatrix } from '@/components/Dashboard/MultiStandardMatrix';
import { BaselineBanner } from '@/components/Baseline/BaselineBanner';
import { SecurityTxtModal } from '@/components/Compliance/SecurityTxtModal';
import { useProjectStore } from '@/store/projectStore';
import type { DiagramNode, DiagramEdge } from '@/types';
import { measureTargetKey, measureWorkFilters, readMeasureTarget } from '@/utils/measurePlanning';
import { isMeasureCommentId } from '@/utils/measureDiscussion';
import { collectTraceabilityReport } from '@/utils/traceabilityGaps';

const TABS = ['overview', 'risks', 'compliance', 'measures', 'compare'] as const;

type TabId = typeof TABS[number];

interface LockState {
  isLocked: boolean;
  lockedLabel: string | null;
  lockedByName: string | null;
  lockedAt: string | null;
  parentId: string | null;
}

interface Props {
  diagramId: string;
  projectId: string;
  diagramName: string;
  versionId: string | null;
  initialNodes: unknown[];
  ciLatest: CiLatest[];
  requirements: ProductSecurityRequirement[];
  requirementVerification: RequirementVerificationData;
  iec62443: boolean;
  craChecklist: CraChecklist;
  operatingProfile: OperatingProfile | null;
  initialEdges: unknown[];
  modelDismissed: Record<string, string>;
  annexVii: AnnexViiRow[];
  lockState: LockState;
}

export default function DashboardClient({ diagramId, projectId, diagramName, versionId, initialNodes, ciLatest, requirements, requirementVerification, iec62443, craChecklist, operatingProfile, initialEdges, modelDismissed, annexVii, lockState }: Props) {
  const { t: pt } = usePanelsT();
  const comparisonT = useVersionComparisonT();
  const { t: measureT } = useMeasurePlanningT();
  const nodes = initialNodes as DiagramNode[];
  const [exporting, setExporting] = useState<'pdf' | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [securityTxtOpen, setSecurityTxtOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const { setProject } = useProjectStore();
  const router = useRouter();
  const searchParams = useSearchParams();

  const requestedTab = searchParams.get('tab');
  const mappedTab = requestedTab === 'sdl_checklist' ? 'compliance' : requestedTab;
  const validTab: TabId = TABS.includes(mappedTab as TabId) ? (mappedTab as TabId) : 'overview';
  const measureFilter = measureWorkFilters.find((filter) => filter === searchParams.get('filter')) ?? 'all';
  const measureTarget = readMeasureTarget(
    searchParams.get('measureDiagram') ?? diagramId, searchParams.get('component'), searchParams.get('measure'),
  );
  const measureVersionId = searchParams.get('version') ?? '';
  const measureBoard = searchParams.get('measureView') === 'board';
  const discussion = searchParams.get('discussion');

  const setTab = useCallback((id: TabId) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', id);
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [router, searchParams]);

  const setMeasureVersion = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set('version', id);
    else params.delete('version');
    params.delete('discussion');
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const setMeasureView = (board: boolean) => {
    const params = new URLSearchParams(searchParams.toString());
    if (board) params.set('measureView', 'board');
    else params.delete('measureView');
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setExportMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    setProject({
      projectId,
      activeVersion: lockState.isLocked
        ? { id: '', number: 0, status: 'frozen', label: lockState.lockedLabel ?? '', frozenAt: lockState.lockedAt, frozenByName: lockState.lockedByName }
        : null,
    });
  }, [lockState.isLocked]);

  const summary = useMemo(() => aggregateDiagram(nodes, ciLatest, requirements), [nodes, ciLatest, requirements]);

  const handleExportPdf = () => {
    setExporting('pdf');
    setExportMenuOpen(false);
    exportPdf(
      diagramName,
      summary,
      { iec62443, templateBased: hasTemplateThreats(nodes), unconfirmed: countDrafts(nodes) },
      craChecklist,
      applyDismissals(
        checkModel({ nodes, edges: initialEdges as DiagramEdge[], decidedRequirements: new Set(Object.keys(craChecklist)), operatingProfile }),
        modelDismissed,
      ),
      annexVii,
      operatingProfile,
      requirements,
      requirementVerification,
    ).finally(() => setExporting(null));
  };

  return (
    <div className="min-h-screen bg-[#faf9f7]">
      <header className="sticky top-0 z-10 border-b border-[#e5e1d8] bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link href={`/diagram/${diagramId}`} className="flex shrink-0 items-center gap-1.5 text-sm text-[#6b6460] hover:text-[#1a1917] transition-colors">
                <ArrowLeft size={15} />{pt.reports.backToEditor}
              </Link>
              <span className="text-[#c8c0b0]">|</span>
              <div className="flex min-w-0 items-center gap-2">
                <Shield size={16} className="shrink-0 text-[#1e293b]" />
                <span className="truncate text-sm font-semibold text-[#1a1917]" title={diagramName}>{diagramName}</span>
                <span className="text-xs text-[#6b6460] hidden sm:inline">- {pt.reports.title}</span>
                {lockState.isLocked && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    v{lockState.lockedLabel}
                  </span>
                )}
              </div>
            </div>

            {/* Export Actions Menu */}
            <div className="relative flex items-center gap-2" ref={exportMenuRef}>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={exporting !== null}
                className="flex items-center gap-2 rounded-lg bg-[#1e293b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#374151] disabled:opacity-50"
              >
                {exporting === 'pdf' ? <RefreshCw size={13} className="animate-spin" /> : <FileText size={13} />}
                {validTab === 'measures' && measureVersionId ? measureT.archive.workingPdf : pt.reports.exportPdf}
              </button>

              <button
                type="button"
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                onClick={() => setExportMenuOpen(!exportMenuOpen)}
                className="flex items-center gap-1.5 rounded-lg border border-[#e5e1d8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1a1917] hover:bg-[#faf9f7]"
              >
                <Download size={13} />
                {pt.reports.complianceExports}
                <ChevronDown size={12} className={exportMenuOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>

              {exportMenuOpen && (
                <div className="absolute left-0 top-full z-50 mt-1.5 w-72 max-w-[calc(100vw-3rem)] rounded-xl border border-[#e5e1d8] bg-white p-1.5 text-xs shadow-xl sm:left-auto sm:right-0">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase text-[#6b6460] border-b border-[#f4f1ec]">
                    {pt.reports.exportFormats}
                  </div>

                      <a
                        href={`/api/projects/${projectId}/sbom/export?format=cyclonedx`}
                        download
                        onClick={() => setExportMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-[#faf9f7] text-[#1a1917] transition-colors"
                      >
                        <Code size={14} className="text-indigo-600" />
                        <div>
                          <div className="font-semibold">BSI CycloneDX 1.6 SBOM</div>
                          <div className="text-[10px] text-[#6b6460]">{pt.misc.export.bsiTax}</div>
                        </div>
                      </a>

                      <a
                        href={`/api/projects/${projectId}/sbom/export?format=spdx`}
                        download
                        onClick={() => setExportMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-[#faf9f7] text-[#1a1917] transition-colors"
                      >
                        <Code size={14} className="text-cyan-600" />
                        <div>
                          <div className="font-semibold">BSI SPDX 3.0.1 SBOM</div>
                          <div className="text-[10px] text-[#6b6460]">SPDX 3.0 JSON-LD Standard</div>
                        </div>
                      </a>

                      <a
                        href={`/api/projects/${projectId}/soa?format=csv`}
                        download
                        onClick={() => setExportMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-[#faf9f7] text-[#1a1917] transition-colors"
                      >
                        <FileSpreadsheet size={14} className="text-green-600" />
                        <div>
                          <div className="font-semibold">CRA Statement of Applicability (SoA)</div>
                          <div className="text-[10px] text-[#6b6460]">{pt.misc.export.csv}</div>
                        </div>
                      </a>

                      <a
                        href={`/api/projects/${projectId}/soa?format=md`}
                        download
                        onClick={() => setExportMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-[#faf9f7] text-[#1a1917] transition-colors"
                      >
                        <FileText size={14} className="text-amber-600" />
                        <div>
                          <div className="font-semibold">{pt.reports.soaMarkdown}</div>
                          <div className="text-[10px] text-[#6b6460]">{pt.misc.export.md}</div>
                        </div>
                      </a>

                      <a
                        href={`/api/projects/${projectId}/oscal`}
                        download
                        onClick={() => setExportMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-[#faf9f7] text-[#1a1917] transition-colors"
                      >
                        <Sparkles size={14} className="text-purple-600" />
                        <div>
                          <div className="font-semibold">NIST OSCAL v1.1.0 JSON</div>
                          <div className="text-[10px] text-[#6b6460]">{pt.misc.export.oscal}</div>
                        </div>
                      </a>

                  <button
                    onClick={() => {
                      setExportMenuOpen(false);
                      setSecurityTxtOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-[#faf9f7] text-[#1a1917] transition-colors border-t border-[#f4f1ec] mt-1"
                  >
                    <Key size={14} className="text-blue-600" />
                    <div className="text-left">
                      <div className="font-semibold">security.txt &amp; CVD-Policy</div>
                      <div className="text-[10px] text-[#6b6460]">RFC 9116 / BSI TR-03183-3 Generator</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>

          <nav aria-label={pt.reports.title} className="flex gap-1 -mb-px overflow-x-auto whitespace-nowrap">
            {TABS.map(tab => (
              <button
                key={tab}
                type="button"
                aria-pressed={validTab === tab}
                onClick={() => setTab(tab)}
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  validTab === tab
                    ? 'border-[#1e293b] text-[#1a1917]'
                    : 'border-transparent text-[#6b6460] hover:text-[#1a1917] hover:border-[#c8c0b0]'
                }`}
              >
                {tab === 'compare' ? comparisonT.title : pt.reports.tabs[tab]}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <BaselineBanner />

      <main className="mx-auto max-w-7xl px-6 py-6 space-y-6">
        {validTab === 'overview' && (
          <>
            <p className="text-sm text-[#6b6460]">{pt.reports.intro}</p>
            <NextSteps summary={summary} iec62443={iec62443} />
            <SummaryCards summary={summary} iec62443={iec62443} />
            <RiskHeatmap key={`${diagramId}:${versionId}`} risks={summary.risks} diagramId={diagramId} versionId={versionId} />
          </>
        )}

        {validTab === 'risks' && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="xl:col-span-2"><ThreatsBreakdown threats={summary.threats} /></div>
            <div className="xl:col-span-2">
              <TraceabilityGaps key={`${diagramId}:${versionId}`} report={collectTraceabilityReport(summary, requirements)}
                projectId={projectId} diagramId={diagramId} versionId={versionId} />
            </div>
            <RiskTreatmentPanel risks={summary.risks} diagramId={diagramId} versionId={versionId} />
            <RiskDecisionEvidencePanel key={projectId} projectId={projectId} />
            <div className="xl:col-span-2"><RiskAssessmentHistory key={diagramId} diagramId={diagramId} /></div>
            <div className="xl:col-span-2"><TraceabilityMatrix rows={summary.traceabilityRows} projectId={projectId} /></div>
          </div>
        )}

        {validTab === 'compliance' && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {iec62443 && <ComplianceOverview compliance={summary.compliance} />}
            <CRAReadinessPanel summary={summary} isLocked={lockState.isLocked} />
            {iec62443 && <div className="xl:col-span-2"><IecZoneGaps key={diagramId} diagramId={diagramId} nodes={nodes} ciLatest={ciLatest} /></div>}
            {iec62443 && <div className="xl:col-span-2"><IecConduitGaps key={diagramId} diagramId={diagramId} nodes={nodes}
              edges={initialEdges as DiagramEdge[]} ciLatest={ciLatest} /></div>}
            {iec62443 && <div className="min-w-0 xl:col-span-2"><IecSecurityLevels key={diagramId} diagramId={diagramId} /></div>}
            {iec62443 && <div className="xl:col-span-2"><MultiStandardMatrix summary={summary} /></div>}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e1d8] bg-white p-5 text-sm text-[#3d3a36] xl:col-span-2">
              <p>{pt.reports.sdlMoved}</p>
              <Link href="/organisation" className="rounded-lg bg-[#1a1714] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#3d3a36]">{pt.reports.toOrg}</Link>
            </div>
          </div>
        )}

        {validTab === 'measures' && (
          <ProductMeasuresPanel key={JSON.stringify([projectId, measureFilter, measureTarget && measureTargetKey(measureTarget)])}
            projectId={projectId} projectName={diagramName} initialFilter={measureFilter} target={measureTarget}
            versionId={measureVersionId} onVersionChange={setMeasureVersion} board={measureBoard} onViewChange={setMeasureView}
            requestedComment={isMeasureCommentId(discussion) ? discussion : undefined} />
        )}

        {validTab === 'compare' && <>
          <ReleaseImpactPanel key={`${projectId}:impact`} projectId={projectId} />
          <VersionComparisonPanel key={projectId} projectId={projectId} projectName={diagramName} dashboardDiagramId={diagramId} />
        </>}
      </main>

      <SecurityTxtModal
        isOpen={securityTxtOpen}
        onClose={() => setSecurityTxtOpen(false)}
        projectName={diagramName}
      />
    </div>
  );
}
