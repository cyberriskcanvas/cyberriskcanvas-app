'use server';

import { assertProjectAccess } from '@/lib/access';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getOrg } from '@/lib/organisationStore';
import { loadJourneyData } from '@/lib/journeyData';
import { productGate } from '@/features/server';
import { sanitizeDismissed } from '@/lib/modelCheckDismissed';
import { sanitizeCraChecklist } from '@/lib/craChecklist';
import { sanitizeReadiness } from '@/lib/readiness';
import { sanitizeSdlChecklist } from '@/lib/sdlChecklist';
import { sanitizeSecurityTxt } from '@/lib/organisation';
import { READINESS_QUESTIONS } from '@/data/readinessQuestions';
import { TR03185_REQUIREMENTS } from '@/data/tr03185';
import { applyDismissals, checkModel } from '@/utils/modelCheck';
import { daysUntilSupportEnd, deriveJourney } from '@/utils/deriveJourney';
import { deriveOrgStations, type OrgStation } from '@/utils/orgJourney';
import { portfolioIndicators, summarizeProduct, type PortfolioIndicators, type PortfolioSnapshotRow, type ProductSummary } from '@/utils/portfolio';
import { readMeasureDiagrams } from '@/lib/releaseDiagrams';
import { readPortfolioSnapshots } from '@/lib/portfolioSnapshots';
import { riskPlanningDate } from '@/utils/riskPlanning';
import type { DiagramEdge, DiagramNode } from '@/types';
import { visibleProjectIds } from './projects';

export interface PortfolioRow {
  projectId: string;
  diagramId: string | null;
  name: string;
  productFamily: string | null;
  teamName: string | null;
  craClass: string | null;
  versionNumber: number | null;
  /** Display name of the newest frozen version, i.e. the last release. */
  lastRelease: string | null;
  summary: ProductSummary;
  indicators: PortfolioIndicators | null;
}

export interface Portfolio {
  org: OrgStation[];
  rows: PortfolioRow[];
  snapshots: PortfolioSnapshotRow[];
}

const SDL_IDS: ReadonlySet<string> = new Set(TR03185_REQUIREMENTS.map((r) => r.id));
const ORG_QUESTION_IDS = READINESS_QUESTIONS.filter((q) => q.scope === 'org').map((q) => q.id);

/** Roadmap progress, release gate, findings, Art. 14 cases and support end of every product the user can see, plus the organisation's own roadmap. */
export async function getPortfolio(): Promise<Portfolio> {
  const session = await requireSession();
  const visible = await visibleProjectIds(session.user.id);
  const [rows, org, orgReadiness] = await Promise.all([
    readPortfolioRows(visible),
    getOrg(),
    prisma.orgReadiness.findUnique({ where: { id: 'org' } }),
  ]);

  const orgStations = deriveOrgStations({
    name: org.name, publisherName: org.publisherName, publisherNamespace: org.publisherNamespace, contactDetails: org.contactDetails,
    securityTxt: sanitizeSecurityTxt(org.securityTxt), checklist: sanitizeCraChecklist(org.craChecklist), sdl: sanitizeSdlChecklist(org.sdlChecklist, SDL_IDS),
    sdlTotal: TR03185_REQUIREMENTS.length, readiness: sanitizeReadiness(orgReadiness?.answers), readinessQuestionIds: ORG_QUESTION_IDS,
  });

  const snapshots = await readPortfolioSnapshots(rows.flatMap(({ projectId, indicators }) => indicators ? [projectId] : []));
  return { org: orgStations, rows, snapshots };
}

export async function getPortfolioProduct(projectId: string): Promise<PortfolioRow | null> {
  if (typeof projectId !== 'string' || !projectId || projectId.length > 200 || projectId.includes('\0')) return null;
  const { user } = await requireSession();
  await assertProjectAccess(projectId, user.id);
  const [row] = await readPortfolioRows([projectId]);
  return row ?? null;
}

async function readPortfolioRows(ids: string[] | null): Promise<PortfolioRow[]> {
  const projects = await prisma.project.findMany({
    where: ids !== null ? { id: { in: ids } } : undefined,
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true, name: true, craClass: true, modelCheckDismissed: true, gateFailOn: true,
      team: { select: { name: true } },
      diagrams: { where: { deletedAt: null }, select: { id: true, nodes: true, edges: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      versions: { orderBy: { number: 'desc' }, select: { id: true, number: true, label: true, status: true } },
    },
  });
  const diagramsByProject = new Map<string, Awaited<ReturnType<typeof readMeasureDiagrams>>>();
  const today = riskPlanningDate();
  for (const diagram of await readMeasureDiagrams(projects.map(({ id }) => id))) {
    const diagrams = diagramsByProject.get(diagram.projectId);
    if (diagrams) diagrams.push(diagram);
    else diagramsByProject.set(diagram.projectId, [diagram]);
  }

  // ponytail: one query set per product, fine for small teams; cache or materialise when lists grow to hundreds
  return Promise.all(projects.map(async (p): Promise<PortfolioRow> => {
    const active = p.versions.find((v) => v.status === 'active');
    const release = p.versions.find((v) => v.status === 'frozen');
    const diagram = p.diagrams[0];
    const nodes = (diagram?.nodes ?? []) as unknown as DiagramNode[];
    const edges = (diagram?.edges ?? []) as unknown as DiagramEdge[];

    const gate = active ? await productGate(active.id, p.gateFailOn) : null;
    const ciLatest = gate?.ciLatest ?? null;
    const gateReasons = gate?.gateReasons ?? null;
    const gatePass = gate?.gatePass ?? null;
    const openHigh = gate?.openHigh ?? null;

    const data = await loadJourneyData(p.id);
    const modelFindings = applyDismissals(
      checkModel({ nodes, edges, decidedRequirements: new Set(Object.keys(data.checklist)), operatingProfile: data.operatingProfile ?? null }),
      sanitizeDismissed(p.modelCheckDismissed),
    ).open;
    const stations = deriveJourney({ nodes, ciLatest, gateReasons, data, modelFindings });

    return {
      projectId: p.id,
      diagramId: diagram?.id ?? null,
      name: p.name,
      productFamily: data.productFamily,
      teamName: p.team?.name ?? null,
      craClass: p.craClass,
      versionNumber: active?.number ?? null,
      lastRelease: release ? (release.label?.trim() || `v${release.number}`) : null,
      indicators: active ? portfolioIndicators(diagramsByProject.get(p.id) ?? [], ciLatest, today,
        !!data.docsReady?.annexII && !!data.docsReady.declaration, !!data.hasSbom) : null,
      summary: summarizeProduct({
        stations, gatePass, openHigh, incidents: data.incidents ?? { open: 0, overdue: 0 },
        supportDays: daysUntilSupportEnd(data.supportPeriodEnd), assessment: data.assessment ?? 'none',
      }),
    };
  }));
}
