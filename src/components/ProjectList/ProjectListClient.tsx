'use client';

import { usePanelsT } from '@/i18n/panels';
import { usePortfolioT } from '@/i18n/portfolio';
import { useProtectionProfileT } from '@/i18n/protectionProfile';
import { getPortfolio, type Portfolio, type PortfolioRow } from '@/actions/portfolio';
import { OrganisationStrip, PortfolioOverview, ProductStatus, ProductTable } from './PortfolioParts';
import { ManagementAiSummary } from './ManagementAiSummary';
import { MyMeasures } from './MyMeasures';
import { MyMeasureMentions } from './MyMeasureMentions';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus, Trash2, Shield, Folder, Calendar, ChevronRight, ChevronDown,
  AlertCircle, Settings, LogOut, Lock, ShieldCheck, ShieldAlert, GitCommitHorizontal, Building2, LayoutGrid, Table2,
} from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import { assignProjectTeam, createProject, deleteProject } from '@/actions/projects';
import { SetupWizard } from '@/components/Wizard/SetupWizard';
import { generateDiagram } from '@/components/Wizard/generateDiagram';
import { addGuidedDraft, addGuidedFacts } from '@/components/Wizard/guidedDraft';
import type { WizardAnswers } from '@/components/Wizard/generateDiagram';
import type { OperatingProfile } from '@/lib/protectionProfile';
import type { Project } from '@/types';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/format';

type ProjectWithMeta = Project & {
  ownerId?: string | null;
  _count?: { diagrams: number };
  diagrams?: { id: string }[];
  team?: { id: string; name: string } | null;
};

function ProjectCard({
  project,
  status,
  teams,
  canEditTeam,
  canMakePersonal,
  onAssignTeam,
  onOpen,
  onDelete,
}: {
  project: ProjectWithMeta;
  status?: PortfolioRow;
  teams: Array<{ id: string; name: string }>;
  canEditTeam: boolean;
  canMakePersonal: boolean;
  onAssignTeam: (teamId: string | null) => void;
  onOpen: () => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  const { t } = usePortfolioT();
  const { t: prt } = useProtectionProfileT();
  const versions = project.versions ?? [];
  const activeVersion = versions.find((v) => v.status === 'active');
  const frozenCount = versions.filter((v) => v.status === 'frozen').length;
  const hasVersions = versions.length > 0;

  return (
    <div
      onClick={onOpen}
      className="group relative cursor-pointer rounded-xl border border-[#e5e1d8] bg-white p-5 transition-all hover:border-[#1e293b] hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e5e1d8] bg-[#f4f1ec]">
            <Shield size={17} className="text-[#1e293b]" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold truncate text-[#1a1917] group-hover:text-[#1e293b]">
                {project.name}
              </span>
              {hasVersions && activeVersion && (
                <span className="shrink-0 rounded-full bg-[#f4f1ec] px-2 py-0.5 text-[10px] font-semibold text-[#6b6460]">
                  v{activeVersion.number}
                </span>
              )}
              {frozenCount > 0 && (
                <span className="shrink-0 flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  <Lock size={9} />
                  {t.frozen(frozenCount)}
                </span>
              )}
            </div>
            {project.description && (
              <p className="mt-0.5 text-xs text-[#6b6460] line-clamp-1">{project.description}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <div className="flex items-center gap-1 text-[11px] text-[#c8c0b0]">
            <Calendar size={11} />
            <span className="hidden sm:inline">{formatDate(project.updatedAt)}</span>
          </div>
          <button
            onClick={onDelete}
            className="ml-1 opacity-0 group-hover:opacity-100 flex h-7 w-7 items-center justify-center rounded-lg text-[#c8c0b0] hover:bg-red-50 hover:text-red-600 transition-all"
          >
            <Trash2 size={13} />
          </button>
          <ChevronRight size={14} className="text-[#c8c0b0] group-hover:text-[#1e293b] transition-colors" />
        </div>
      </div>

      {status && <ProductStatus row={status} />}

      {teams.length > 0 && canEditTeam && (
        <div
          className="mt-3 flex items-center justify-between gap-2 border-t border-[#f4f1ec] pt-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[11px] text-[#9b9590]">{prt.team.label}</span>
          <select
            value={project.team?.id ?? ''}
            onChange={(e) => onAssignTeam(e.target.value || null)}
            className="max-w-[170px] rounded border border-[#e5e1d8] bg-[#faf9f7] px-2 py-0.5 text-[11px] text-[#3d3a36] focus:border-[#1e293b] focus:outline-none"
          >
            {(canMakePersonal || !project.team?.id) && <option value="">{prt.team.personal}</option>}
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id}>{tm.name}</option>
            ))}
          </select>
        </div>
      )}

      {/* Version timeline strip */}
      {frozenCount > 0 && (
        <div className="mt-3 flex items-center gap-1 overflow-x-auto">
          {versions
            .slice()
            .sort((a, b) => a.number - b.number)
            .map((v) => (
              <div
                key={v.id}
                title={v.label ? `v${v.number}: ${v.label}` : `v${v.number}`}
                className={cn(
                  'flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0',
                  v.status === 'frozen'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-[#f4f1ec] text-[#6b6460]',
                )}
              >
                <GitCommitHorizontal size={9} />
                v{v.number}{v.label ? ` · ${v.label}` : ''}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  initialProjects: ProjectWithMeta[];
  canViewSecurity?: boolean;
  teams?: Array<{ id: string; name: string }>;
}

export default function ProjectListClient({ initialProjects, canViewSecurity, teams = [] }: Props) {
  const router = useRouter();
  const { t: pt } = usePanelsT();
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin';
  const [, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [projects, setProjects] = useState(initialProjects);
  const [showWizard, setShowWizard] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t: ptf } = usePortfolioT();
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolioRequest, setPortfolioRequest] = useState(0);
  const [teamFilter, setTeamFilter] = useState('');
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const userMenuRef = useRef<HTMLDivElement>(null);

  // The list renders at once; the status of every product fills in when the portfolio has loaded
  useEffect(() => {
    try { if (localStorage.getItem('crc-list-view') === 'table') setView('table'); } catch { /* storage blocked */ }
  }, []);
  useEffect(() => {
    let active = true;
    setPortfolioError(false);
    getPortfolio().then((result) => { if (active) setPortfolio(result); })
      .catch(() => { if (active) setPortfolioError(true); });
    return () => { active = false; };
  }, [portfolioRequest]);
  const portfolioTeams = [...new Map(projects.flatMap(({ team }) => team ? [[team.id, team.name] as const] : [])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  const hasPersonalProjects = projects.some(({ team }) => !team);
  const selectedTeam = (teamFilter === 'personal' && hasPersonalProjects) || portfolioTeams.some(([id]) => id === teamFilter) ? teamFilter : '';
  const visibleProjects = projects.filter(({ team }) => !selectedTeam || (selectedTeam === 'personal' ? !team : team?.id === selectedTeam));
  const visibleIds = new Set(visibleProjects.map(({ id }) => id));
  const portfolioRows = portfolio?.rows.filter(({ projectId }) => visibleIds.has(projectId)) ?? [];
  const chooseView = (v: 'cards' | 'table') => {
    setView(v);
    try { localStorage.setItem('crc-list-view', v); } catch { /* storage blocked */ }
  };

  useEffect(() => {
    if (!showUserMenu) return;
    const handleClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setShowUserMenu(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showUserMenu]);

  const doCreate = (
    name: string,
    description: string,
    teamId?: string,
    nodes?: ReturnType<typeof generateDiagram>['nodes'],
    edges?: ReturnType<typeof generateDiagram>['edges'],
    craClass?: WizardAnswers['craClass'],
    operatingProfile?: OperatingProfile,
  ) => {
    setCreating(true);
    startTransition(async () => {
      try {
        const project = await createProject(name, description || undefined, teamId, nodes, edges, craClass, operatingProfile);
        router.push(`/diagram/${(project as unknown as { diagrams?: { id: string }[] }).diagrams?.[0]?.id ?? ''}`);
        router.refresh();
      } catch (err) {
        setCreating(false);
        setError(err instanceof Error ? err.message : 'Failed to create project');
      }
    });
  };

  const handleWizardComplete = (answers: WizardAnswers) => {
    const { nodes, edges } = generateDiagram(answers);
    setShowWizard(false);
    // Wizard projects start with drafted threats/assets to confirm, tailored to the chosen protection zone
    doCreate(
      answers.projectName,
      answers.projectDescription,
      answers.teamId,
      addGuidedFacts(addGuidedDraft(nodes, answers.systemType, answers.operatingProfile), edges, answers.operatingProfile),
      edges,
      answers.craClass,
      answers.operatingProfile,
    );
  };

  const handleWizardSkip = (name: string, description: string, teamId?: string, operatingProfile?: OperatingProfile) => {
    setShowWizard(false);
    doCreate(name, description, teamId, [], [], undefined, operatingProfile);
  };

  const handleAssignTeam = (projectId: string, teamId: string | null) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await assignProjectTeam(projectId, teamId);
        setProjects((list) =>
          list.map((p) =>
            p.id === projectId
              ? { ...p, team: res.teamId && res.teamName ? { id: res.teamId, name: res.teamName } : null }
              : p,
          ),
        );
        setPortfolioRequest((value) => value + 1);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to assign team');
      }
    });
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(pt.misc.confirmDeleteProject)) return;
    startTransition(async () => {
      try {
        await deleteProject(id);
        setProjects((p) => p.filter((proj) => proj.id !== id));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete project');
      }
    });
  };

  const openProject = (project: ProjectWithMeta) => {
    router.push(`/diagram/${project.diagrams?.[0]?.id ?? ''}`);
  };

  const navBtnClass = 'flex items-center gap-1.5 rounded-lg border border-[#e5e1d8] px-3 py-2 text-sm text-[#6b6460] hover:bg-[#f4f1ec] hover:text-[#1a1917] transition-colors';
  const userName = session?.user?.name ?? session?.user?.email ?? '';
  const userInitials = (userName || 'U').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-[#faf9f7]">
      {showWizard && (
        <SetupWizard
          teams={teams}
          onComplete={handleWizardComplete}
          onSkip={handleWizardSkip}
          onCancel={() => setShowWizard(false)}
        />
      )}

      <header className="border-b border-[#e5e1d8] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1e293b]">
              <Shield size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#1a1917]">CyberRisk Canvas</h1>
              <p className="text-[11px] text-[#6b6460]">Cybersecurity Platform · IEC 62443</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button onClick={() => router.push('/admin')} className={navBtnClass}>
                <ShieldCheck size={15} /> <span className="hidden md:inline">Administration</span>
              </button>
            )}
            <button onClick={() => router.push('/organisation')} className={navBtnClass}>
              <Building2 size={15} /> <span className="hidden md:inline">{ptf.orgTitle}</span>
            </button>
            {canViewSecurity && (
              <button onClick={() => router.push('/security')} className={navBtnClass}>
                <ShieldAlert size={15} /> <span className="hidden md:inline">Security Overview</span>
              </button>
            )}
            <button
              onClick={() => setShowWizard(true)}
              className="flex items-center gap-2 rounded-lg bg-[#1e293b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#374151] transition-colors"
            >
              <Plus size={16} /> New Project
            </button>

            <div className="relative ml-1" ref={userMenuRef}>
              <button
                onClick={() => setShowUserMenu((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-[#e5e1d8] py-1.5 pl-1.5 pr-2 text-sm text-[#6b6460] hover:bg-[#f4f1ec] hover:text-[#1a1917] transition-colors"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#1e293b] text-[11px] font-semibold text-white">
                  {userInitials}
                </span>
                <ChevronDown size={14} className={cn('transition-transform', showUserMenu && 'rotate-180')} />
              </button>

              {showUserMenu && (
                <div className="absolute right-0 top-full z-10 mt-2 w-56 overflow-hidden rounded-lg border border-[#e5e1d8] bg-white shadow-lg">
                  <div className="border-b border-[#e5e1d8] px-3.5 py-3">
                    <p className="truncate text-sm font-semibold text-[#1a1917]">{userName || 'Account'}</p>
                    {session?.user?.email && (
                      <p className="truncate text-xs text-[#6b6460]">{session.user.email}</p>
                    )}
                  </div>
                  <button
                    onClick={() => { setShowUserMenu(false); router.push('/settings'); }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#6b6460] hover:bg-[#f4f1ec] hover:text-[#1a1917] transition-colors"
                  >
                    <Settings size={15} /> Account Settings
                  </button>
                  <button
                    onClick={() => signOut({ callbackUrl: '/login' })}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#6b6460] hover:bg-[#f4f1ec] hover:text-[#1a1917] transition-colors"
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {creating && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-[#e5e1d8] bg-white px-5 py-4 text-sm text-[#6b6460]">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1e293b] border-t-transparent" />
            Creating project…
          </div>
        )}

        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={16} />{error}
          </div>
        )}

        {portfolio && <OrganisationStrip stations={portfolio.org} />}
        {projects.length > 0 && <>
          <MyMeasures />
          <MyMeasureMentions />
        </>}

        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#e5e1d8] bg-white">
              <Folder size={28} className="text-[#c8c0b0]" />
            </div>
            <p className="text-[#6b6460]">No projects yet</p>
            <button onClick={() => setShowWizard(true)}
              className="mt-4 flex items-center gap-2 rounded-lg bg-[#1e293b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#374151] transition-colors">
              <Plus size={16} /> Create Project
            </button>
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div className="text-xs font-medium text-[#6b6460]">
                <label htmlFor="portfolio-team">{ptf.team}</label>
                <select id="portfolio-team" value={selectedTeam} onChange={(event) => setTeamFilter(event.target.value)}
                  className="ml-2 max-w-48 rounded-lg border border-[#e5e1d8] bg-white px-2 py-1.5 text-sm">
                  <option value="">{ptf.allTeams}</option>
                  {portfolioTeams.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  {hasPersonalProjects && <option value="personal">{ptf.withoutTeam}</option>}
                </select>
              </div>
              <div className="inline-flex rounded-lg border border-[#e5e1d8] bg-white p-0.5">
                {([['cards', ptf.cards, LayoutGrid], ['table', ptf.table, Table2]] as const).map(([k, text, Icon]) => (
                  <button key={k} onClick={() => chooseView(k)} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium', view === k ? 'bg-[#1e293b] text-white' : 'text-[#6b6460] hover:bg-[#f4f1ec]')}>
                    <Icon size={13} />{text}
                  </button>
                ))}
              </div>
            </div>
            {portfolio ? <PortfolioOverview rows={portfolioRows} products={visibleProjects.length} snapshots={portfolio.snapshots} />
              : portfolioError ? <p role="alert" className="mb-4 text-sm text-red-700">{ptf.unavailable}{' '}
                <button type="button" className="underline" onClick={() => setPortfolioRequest((value) => value + 1)}>{ptf.retry}</button>
              </p> : <p role="status" className="mb-4 text-sm text-[#6b6460]">{ptf.loading}</p>}
            {portfolio && <ManagementAiSummary rows={portfolioRows} />}
            {view === 'table' && portfolio ? (
              <ProductTable
                rows={portfolioRows}
                onOpen={(r) => router.push(`/diagram/${r.diagramId ?? ''}`)}
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleProjects.map((project) => {
                  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
                  const isOwner = !!currentUserId && project.ownerId === currentUserId;
                  const inProjectTeam = !!project.team?.id && teams.some((tm) => tm.id === project.team?.id);
                  const canEditTeam = inProjectTeam || (!project.team?.id && isOwner);
                  return (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      status={portfolio?.rows.find((r) => r.projectId === project.id)}
                      teams={teams}
                      canEditTeam={canEditTeam}
                      canMakePersonal={isOwner || isAdmin}
                      onAssignTeam={(teamId) => handleAssignTeam(project.id, teamId)}
                      onOpen={() => openProject(project)}
                      onDelete={(e) => handleDelete(project.id, e)}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
