'use client';

import { useState, useEffect, useCallback } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { DiagramCanvas } from '@/components/Canvas/DiagramCanvas';
import { ComponentSidebar } from '@/components/Sidebar/ComponentSidebar';
import { Toolbar } from '@/components/Toolbar/Toolbar';
import { ZoomChip } from '@/components/Toolbar/ZoomChip';
import { DetailPanel } from '@/components/DetailPanel/DetailPanel';
import { TemplateModal } from '@/components/Templates/TemplateModal';
import { VersionPanel } from '@/components/Versioning/VersionPanel';
import { ModelCheckPanel } from '@/components/ModelCheck/ModelCheckPanel';
import { DocumentsView } from '@/components/Documents/DocumentsView';
import { AIAnalysisModal, Art14Banner, AttackPathPanel, CsafWizardView, OperationsView } from '@/features/ui';
import { ProjectNotesPanel } from '@/components/Canvas/ProjectNotesPanel';
import { JourneyView } from '@/components/Tasks/JourneyView';
import { useJourneyT } from '@/i18n/journey';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { NextStepBar } from './NextStepBar';
import { RiskAssessmentView } from './RiskAssessmentView';
import { useJourneyStore } from '@/store/journeyStore';
import { BaselineBanner } from '@/components/Baseline/BaselineBanner';
import { FreezeModal } from '@/components/Baseline/FreezeModal';
import { useDiagramStore } from '@/store/diagramStore';
import { useProjectStore } from '@/store/projectStore';
import type { DiagramNode, DiagramEdge } from '@/types';
import type { AttackPath } from '@/utils/attackPaths';
import type { OperatingProfile } from '@/lib/protectionProfile';
import type { RiskAssessmentTarget } from '@/utils/riskAssessment';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import { PenLine, ShieldAlert, FileCheck2, FileText, ListChecks, Table2 } from 'lucide-react';

import { useT } from '@/hooks/useT';
import { OnboardingTour, resetOnboardingTour } from '@/components/Onboarding/OnboardingTour';

interface VersionState {
  id: string;
  number: number;
  status: 'active' | 'frozen';
  label: string;
  frozenAt: string | null;
  frozenByName: string | null;
}

interface Props {
  diagram: {
    id: string;
    name: string;
    diagramName: string;
    projectId: string;
    nodes: unknown[];
    edges: unknown[];
    viewport: { x: number; y: number; zoom: number };
    initialNotes: string;
    notesUpdatedByName: string | null;
    notesUpdatedAt: string | null;
  };
  user: {
    id: string;
    name: string;
    color: string;
    companyLogo?: string;
    companyName?: string;
  };
  activeVersion: VersionState | null;
  iec62443: boolean;
  operatingProfile: OperatingProfile | null;
  canEdit: boolean;
  initialRequirements: ProductSecurityRequirement[];
  initialComponentId: string | null;
  initialConnectionId: string | null;
  initialComponentTab: 'overview' | 'measures' | 'iec62443';
  initialMeasureId: string | null;
  initialProjectTab: 'assessment' | 'operations' | null;
  initialAssessmentView: 'requirements' | 'risks';
  riskAssessmentTarget: RiskAssessmentTarget | null;
}

type ProjectTab = 'tasks' | 'design' | 'assessment' | 'operations' | 'documents' | 'csaf';

export default function DiagramEditorClient({
  diagram, user, activeVersion, iec62443, operatingProfile, canEdit, initialRequirements,
  initialComponentId, initialConnectionId, initialComponentTab, initialMeasureId, initialProjectTab, initialAssessmentView, riskAssessmentTarget,
}: Props) {
  const t = useT();
  const journeyT = useJourneyT();
  const riskAssessmentT = useRiskAssessmentT();
  const [activeTab, setActiveTab] = useState<ProjectTab>(initialComponentId || initialConnectionId ? 'design' : initialProjectTab ?? 'tasks');
  const [skipAutoTour, setSkipAutoTour] = useState(!!(initialComponentId || initialConnectionId));
  const [showTemplates, setShowTemplates] = useState(false);
  const [showComponentLibrary, setShowComponentLibrary] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showAttackPaths, setShowAttackPaths] = useState(false);
  const [showModelCheck, setShowModelCheck] = useState(false);
  const [showFreezeModal, setShowFreezeModal] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [highlightedPath, setHighlightedPath] = useState<AttackPath | null>(null);
  // Track current versionId for operations/CSAF tabs - updates after a successful freeze
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(activeVersion?.id ?? null);
  const [requirements, setRequirements] = useState(initialRequirements);
  const mergeRequirements = useCallback((incoming: ProductSecurityRequirement[]) => {
    setRequirements((current) => {
      const byId = new Map(current.map((requirement) => [requirement.id, requirement]));
      for (const requirement of incoming) {
        if ((byId.get(requirement.id)?.revision ?? 0) < requirement.revision) byId.set(requirement.id, requirement);
      }
      return [...byId.values()].sort((a, b) => a.number - b.number);
    });
  }, []);
  const editableVersionId = canEdit && activeVersion?.status !== 'frozen' ? currentVersionId : null;

  const { setProject, setVersionFrozen } = useProjectStore();
  // Roadmap data for the roadmap tab and the next-step bar, refreshed on every tab change
  const loadJourney = useJourneyStore((s) => s.load);
  useEffect(() => { loadJourney(diagram.projectId); }, [loadJourney, diagram.projectId, activeTab]);
  const [csafStep, setCsafStep] = useState<'gate' | 'reporting'>('gate');
  const [nextStepHidden, setNextStepHidden] = useState(false);
  const [assessmentFocus, setAssessmentFocus] = useState<{ componentId: string; view: 'risks' | 'assets' } | null>(null);
  const openTab = (tab: ProjectTab, step?: 'reporting') => {
    setSkipAutoTour(false);
    if (tab === 'csaf') setCsafStep(step ?? 'gate');
    setActiveTab(tab);
  };

  const projectTabs = [
    { id: 'tasks', label: journeyT.tab, icon: ListChecks },
    { id: 'design', label: journeyT.tabs.design, icon: PenLine },
    { id: 'assessment', label: riskAssessmentT.title, icon: Table2 },
    { id: 'operations', label: journeyT.tabs.operations, icon: ShieldAlert },
    { id: 'documents', label: journeyT.tabs.documents, icon: FileText },
    { id: 'csaf', label: journeyT.tabs.csaf, icon: FileCheck2 },
  ] as const;

  useEffect(() => {
    const store = useDiagramStore.getState();
    store.setDiagramId(diagram.id);
    store.setNodes((diagram.nodes as DiagramNode[]) ?? []);
    store.setEdges((diagram.edges as DiagramEdge[]) ?? []);
    store.setViewport(diagram.viewport);
  }, [diagram.id]);

  useEffect(() => {
    if (initialComponentId || initialConnectionId) {
      const store = useDiagramStore.getState();
      if (initialComponentId) store.openNodeTab(initialComponentId, initialComponentTab, initialMeasureId);
      else store.selectEdge(initialConnectionId);
      setSkipAutoTour(true);
      setActiveTab('design');
    } else {
      useDiagramStore.setState({ focusedMeasureId: null });
      if (initialProjectTab) setActiveTab(initialProjectTab);
    }
  }, [diagram.id, initialComponentId, initialConnectionId, initialComponentTab, initialMeasureId, initialProjectTab, initialAssessmentView]);

  // The IEC option and operating profile only come from the server when a project is opened:
  // a freeze or a new version must not undo a change made in the product data
  useEffect(() => {
    setProject({ projectId: diagram.projectId, activeVersion: activeVersion ?? null, iec62443, operatingProfile });
  }, [diagram.projectId]);

  useEffect(() => {
    setProject({ projectId: diagram.projectId, activeVersion: activeVersion ?? null });
    setCurrentVersionId(activeVersion?.id ?? null);
    setRequirements(initialRequirements);
  }, [diagram.projectId, activeVersion?.id]);

  const handleCloseAttackPaths = () => {
    setShowAttackPaths(false);
    setHighlightedPath(null);
  };

  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-[#faf9f7] text-[#1a1917] overflow-hidden">
        <Toolbar
          diagramId={diagram.id}
          diagramName={diagram.name}
          onOpenTemplates={() => setShowTemplates(true)}
          onOpenAI={() => setShowAI(true)}
          onOpenVersions={() => setShowVersions((v) => !v)}
          onOpenAttackPaths={() => { setShowAttackPaths((v) => !v); setShowModelCheck(false); setHighlightedPath(null); }}
          onOpenModelCheck={() => { setShowModelCheck((v) => !v); setShowAttackPaths(false); setHighlightedPath(null); }}
          canvasTools={activeTab === 'design'}
          onOpenNotes={() => setShowNotes((v) => !v)}
          versionsOpen={showVersions}
          attackPathsOpen={showAttackPaths}
          modelCheckOpen={showModelCheck}
          notesOpen={showNotes}
          user={user}
          onFreezeBaseline={canEdit ? () => setShowFreezeModal(true) : undefined}
          onBranchProject={canEdit ? () => {/* replaced by version freeze */} : undefined}
        />

        <nav aria-label={journeyT.projectNavigation} className="flex shrink-0 flex-wrap items-center gap-x-1 border-b border-[#e5e1d8] bg-white px-2 sm:px-4">
          {projectTabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={activeTab === id}
              onClick={() => id === 'tasks' ? setActiveTab('tasks') : openTab(id)}
              className={[
                'flex items-center gap-1.5 border-b-2 px-2 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-700 sm:px-3',
                activeTab === id
                  ? 'border-[#1a1714] text-[#1a1714]'
                  : 'border-transparent text-[#6b6460] hover:text-[#3d3a36]',
              ].join(' ')}>
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {label}
            </button>
          ))}
          {activeTab !== 'tasks' && nextStepHidden && (
            <button type="button" onClick={() => setNextStepHidden(false)}
              className="ml-auto rounded-md border border-[#e5e1d8] px-2 py-1 text-xs font-medium text-[#6b6460] hover:bg-[#f4f1ec] hover:text-[#1a1714]">
              {journeyT.bar.show}
            </button>
          )}
        </nav>

        <Art14Banner projectId={diagram.projectId} refreshKey={activeTab} onOpen={() => openTab('csaf', 'reporting')} />
        {activeTab !== 'tasks' && !nextStepHidden && (
          <NextStepBar currentTab={activeTab} onNavigate={openTab} onOpenRoadmap={() => setActiveTab('tasks')}
            onDismiss={() => setNextStepHidden(true)} />
        )}

        {activeTab === 'design' && <BaselineBanner />}

        {activeTab === 'assessment' && (
          <RiskAssessmentView
            key={JSON.stringify([diagram.id, currentVersionId, assessmentFocus?.view ?? initialAssessmentView, assessmentFocus?.componentId ?? null, riskAssessmentTarget])}
            diagramId={diagram.id}
            projectId={diagram.projectId}
            userId={user.id}
            productName={diagram.name}
            diagramName={diagram.diagramName}
            currentVersionId={currentVersionId}
            editableVersionId={editableVersionId}
            target={riskAssessmentTarget}
            requirements={requirements}
            onRequirementsChange={mergeRequirements}
            onOpenDesign={() => openTab('design')}
            initialView={assessmentFocus?.view ?? initialAssessmentView}
            initialComponentId={assessmentFocus?.componentId}
            onOpenComponent={(componentId, tab) => {
              useDiagramStore.getState().openNodeTab(componentId, tab);
              setSkipAutoTour(true);
              setActiveTab('design');
            }}
          />
        )}

        {/* ── Design & TARA tab content ─────────────────────────────────────── */}
        {activeTab === 'design' && (
          <div className="flex flex-1 overflow-hidden">
            <ComponentSidebar onOpenLibrary={editableVersionId ? () => setShowComponentLibrary(true) : undefined} />
            <main data-tour="canvas" className="relative flex-1 overflow-hidden bg-[#eeeae4]">
              <ZoomChip />
              <DiagramCanvas
                diagramId={diagram.id}
                userId={user.id}
                highlightedPath={highlightedPath}
                library={showComponentLibrary && editableVersionId ? {
                  projectId: diagram.projectId,
                  versionId: editableVersionId,
                  onClose: () => setShowComponentLibrary(false),
                } : undefined}
              />
            </main>
            {/* Tour anchor divs – always in DOM so joyride can find targets for detail-panel steps */}
            <div className="relative shrink-0">
              <div data-tour="threats-list" className="absolute right-full top-[15%] w-1 h-1 pointer-events-none" />
              <div data-tour="risk-matrix" className="absolute right-full top-[48%] w-1 h-1 pointer-events-none" />
              <div data-tour="measures-tracker" className="absolute right-full top-[65%] w-1 h-1 pointer-events-none" />
            </div>
            <DetailPanel
              editableVersionId={editableVersionId}
              requirements={requirements}
              onRequirementsChange={mergeRequirements}
              onOpenAssessment={(componentId, view) => {
                setAssessmentFocus({ componentId, view });
                openTab('assessment');
              }}
            />
            {showVersions && (
              <VersionPanel
                diagramId={diagram.id}
                onClose={() => setShowVersions(false)}
                userName={user.name}
              />
            )}
            {showAttackPaths && (
              <AttackPathPanel
                onClose={handleCloseAttackPaths}
                onHighlight={(path) => setHighlightedPath(path)}
                highlightedPathId={highlightedPath?.id ?? null}
              />
            )}
            {showModelCheck && (
              <ModelCheckPanel
                projectId={diagram.projectId}
                diagramId={diagram.id}
                versionId={currentVersionId}
                editable={!!editableVersionId}
                onClose={() => { setShowModelCheck(false); setHighlightedPath(null); }}
                onHighlight={(path) => setHighlightedPath(path)}
              />
            )}
          </div>
        )}

        {/* ── CRA roadmap (Fahrplan) ────────────────────────────────────────── */}
        {activeTab === 'tasks' && (
          <div className="flex flex-1 overflow-hidden">
            <JourneyView
              projectId={diagram.projectId}
              diagramId={diagram.id}
              productName={diagram.name}
              onNavigate={openTab}
              userId={user.id}
              onStartTour={() => { resetOnboardingTour(user.id); openTab('design'); }}
              onOpenModelCheck={() => { setShowAttackPaths(false); setShowModelCheck(true); openTab('design'); }}
            />
          </div>
        )}

        {/* ── Operations & Vulnerabilities tab content ──────────────────────── */}
        {activeTab === 'operations' && currentVersionId && (
          <div className="flex flex-1 overflow-hidden">
            <OperationsView projectId={diagram.projectId} versionId={currentVersionId} canEdit={canEdit} />
          </div>
        )}

        {/* ── Documents tab content ─────────────────────────────────────────── */}
        {activeTab === 'documents' && (
          <div className="flex flex-1 overflow-hidden">
            <DocumentsView projectId={diagram.projectId} />
          </div>
        )}

        {/* ── Advisories & reporting tab content ─────────────────────────────────────── */}
        {activeTab === 'csaf' && (
          <div className="flex flex-1 overflow-hidden">
            <CsafWizardView
              key={csafStep}
              initialStep={csafStep}
              projectId={diagram.projectId}
              projectName={diagram.name}
              companyName={user.companyName}
            />
          </div>
        )}

        <footer className="flex h-6 shrink-0 items-center border-t border-[#e5e1d8] bg-white px-3 gap-4 text-[11px] text-[#6b6460]">
          {activeTab === 'tasks' ? (
            <span>CyberRisk Canvas · {journeyT.title}</span>
          ) : activeTab === 'design' ? (
            <>
              <span>{t.footer.clickNode}</span>
              <span>·</span>
              <span><kbd className="rounded bg-[#f4f1ec] px-1 font-mono text-[#6b6460]">Del</kbd> {t.footer.deleteHint}</span>
            </>
          ) : activeTab === 'assessment' ? (
            <span>CyberRisk Canvas · {riskAssessmentT.title}</span>
          ) : activeTab === 'documents' ? (
            <span>CyberRisk Canvas · {journeyT.tabs.documents}</span>
          ) : activeTab === 'csaf' ? (
            <span>CyberRisk Canvas · CSAF Advisory Wizard - CSAF 2.0 / 2.1 / CycloneDX VEX 1.4</span>
          ) : (
            <span>CyberRisk Canvas · Operations Module</span>
          )}
        </footer>
      </div>

      {showTemplates && <TemplateModal onClose={() => setShowTemplates(false)} />}
      {showAI && <AIAnalysisModal diagramName={diagram.name} canApply={!!editableVersionId} onClose={() => setShowAI(false)} />}
      {showNotes && (
        <ProjectNotesPanel
          projectId={diagram.projectId}
          initialNotes={diagram.initialNotes}
          initialUpdatedByName={diagram.notesUpdatedByName}
          initialUpdatedAt={diagram.notesUpdatedAt}
          currentUserName={user.name}
          onClose={() => setShowNotes(false)}
        />
      )}
      <OnboardingTour userId={user.id} active={activeTab === 'design' && !skipAutoTour} />

      {showFreezeModal && (
        <FreezeModal
          projectId={diagram.projectId}
          onSuccess={(newVersionId, newVersionNumber, nextRequirements) => {
            setVersionFrozen(
              { id: activeVersion?.id ?? '', number: activeVersion?.number ?? 1, status: 'frozen', label: '', frozenAt: new Date().toISOString(), frozenByName: null },
              { id: newVersionId, number: newVersionNumber, status: 'active', label: '', frozenAt: null, frozenByName: null },
            );
            setCurrentVersionId(newVersionId);
            setRequirements(nextRequirements);
            setShowFreezeModal(false);
          }}
          onClose={() => setShowFreezeModal(false)}
        />
      )}
    </ReactFlowProvider>
  );
}
