import type { Content } from 'pdfmake/interfaces';
import type { getReleaseDossier } from '@/actions/releaseDossier';
import { ANNEX_VII_POINTS } from '@/data/annexVII';
import type { ReleaseDossierLabels } from '@/i18n/releaseDossier';
import type { DiagramNode } from '@/types';
import { aggregateDiagram } from './aggregateDiagram';
import { generateAnnexII, generateDeclaration, type DocLang } from './docGenerators';
import { declarationDocument, markdownDocument } from './docPdf';
import { BRAND, dataTable, pdfDocument, renderPdfBytes } from './pdf';
import { requirementCode } from './productSecurityRequirements';
import { buildReleaseArchive, releaseJson } from './releaseArchive';

type Dossier = Awaited<ReturnType<typeof getReleaseDossier>>;
type CoverageState = 'available' | 'partial' | 'missing';

export function dossierCoverage(status: Record<string, CoverageState>, notes: Record<string, string>, attachments: ReadonlyMap<string, string>) {
  return ANNEX_VII_POINTS.map(({ point, content }) => {
    const key = point.replace(/[()]/g, '');
    const attachment = attachments.get(key) ?? null;
    const note = notes[key] ?? null;
    const state = attachment ? 'available' : status[key] ?? (note ? 'partial' : 'missing');
    return { point, key, content, state: state === 'missing' && note ? 'partial' : state, attachment, note };
  });
}

export async function buildDossierArchive(
  { originals, ...dossier }: Dossier, t: ReleaseDossierLabels, lang: DocLang, signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
) {
  const { documentation, release, diagrams, requirements, sboms, tests, releaseGate, releaseBasis } = dossier;
  const facts = documentation?.facts;
  const doc = documentation?.data;
  const annexII = doc && facts ? generateAnnexII(doc, facts, lang) : null;
  const declaration = doc && facts ? generateDeclaration(doc, facts, lang) : null;
  return buildReleaseArchive({
    originals, documentCount: annexII && declaration ? 4 : 2, signal, onProgress,
    makeDocuments: async (evidence) => {
      const attachments = new Map(evidence.flatMap(({ path, references }) => path ? references.flatMap((reference) =>
        reference.kind === 'annexVII' ? [[reference.point, path] as const] : []) : []));
      const charts = diagrams.map(({ id, name, nodes }) => ({
        name: name ?? id, summary: aggregateDiagram(Array.isArray(nodes) ? nodes as unknown as DiagramNode[] : []),
      }));
      const riskCount = charts.reduce((n, { summary }) => n + summary.risks.length, 0);
      const coverage = dossierCoverage({
        '1a': facts?.intendedPurpose ? 'available' : 'missing',
        '1b': 'partial',
        '1d': annexII ? (annexII.missing.length ? 'partial' : 'available') : 'missing',
        '2a': diagrams.length ? 'partial' : 'missing',
        '2b': sboms.length || facts?.vulnerabilityContact || doc?.cvdUrl ? 'partial' : 'missing',
        '3': riskCount ? 'available' : releaseBasis ? 'partial' : 'missing',
        '4': facts?.supportPeriodEnd && facts.supportPeriodRationale ? 'available' : facts?.supportPeriodEnd || facts?.supportPeriodRationale ? 'partial' : 'missing',
        '5': doc?.standards ? 'available' : 'missing',
        '6': tests.length || releaseGate ? 'partial' : 'missing',
        '7': declaration ? 'partial' : 'missing',
        '8': sboms.some(({ components }) => components.length) ? 'available' : 'missing',
      }, Object.fromEntries(Object.entries(doc?.annexVII ?? {}).map(([key, { note }]) => [key, note ?? ''])), attachments);
      const descriptions: Record<string, string | undefined> = {
        '1a': facts?.intendedPurpose ?? undefined, '1b': t.release(release.number, release.label),
        '1d': annexII ? `annex-ii.pdf · ${t.draft}` : undefined, '2a': diagrams.length ? t.architecture : undefined,
        '2b': [facts?.vulnerabilityContact, doc?.cvdUrl, sboms.length ? t.sbom : null].filter(Boolean).join('\n'),
        '3': riskCount ? t.risks : undefined, '4': [facts?.supportPeriodEnd?.slice(0, 10), facts?.supportPeriodRationale].filter(Boolean).join('\n'),
        '5': doc?.standards, '6': tests.length ? t.tests : releaseGate ? t.ci : undefined,
        '7': declaration ? `declaration-draft.pdf · ${t.draft}` : undefined, '8': sboms.length ? t.sbom : undefined,
      };
      const coverageCounts = { available: 0, partial: 0, missing: 0 };
      for (const { state } of coverage) coverageCounts[state] += 1;
      const heading = (text: string): Content => ({ text, color: BRAND, fontSize: 13, bold: true, margin: [0, 12, 0, 5] });
      const content: Content[] = [
        { text: t.title, fontSize: 22, bold: true, color: BRAND },
        { text: facts?.productName ?? dossier.projectId, fontSize: 15, margin: [0, 4, 0, 5] },
        { text: t.release(release.number, release.label), bold: true },
        { text: [release.frozenAt && `${t.releaseDate} · ${release.frozenAt.toISOString().slice(0, 10)}`, release.frozenByName && `${t.releasedBy} · ${release.frozenByName}`].filter(Boolean).join('\n') },
        { text: t.scope, fontSize: 9, margin: [0, 6, 0, 6] },
        ...(!documentation ? [{ text: t.documentationMissing }] : []),
        ...(documentation?.description ? [{ text: documentation.description }] : []),
        heading(t.annex),
        { text: `${t.available} ${coverageCounts.available} · ${t.partial} ${coverageCounts.partial} · ${t.missing} ${coverageCounts.missing}`, margin: [0, 0, 0, 5] },
        dataTable([t.point, t.status, t.detail], coverage.map(({ point, key, state, attachment, note }) => [
          `${point} · ${t.annexPoints[key]}`, t[state], [attachment, descriptions[key], note].filter(Boolean).join('\n') || '–',
        ]), { widths: { 0: 43, 1: 22 }, allowRowBreaks: true }),
        heading(t.architecture),
        charts.length ? dataTable([t.diagrams, t.components, t.risks], charts.map(({ name, summary }) => [
          name, String(summary.components.length), String(summary.risks.length),
        ]), { widths: { 1: 25, 2: 25 }, allowRowBreaks: true }) : { text: t.architectureMissing },
      ];
      if (riskCount) {
        content.push(heading(t.risks), dataTable([t.diagrams, t.component, t.risk, t.initial, t.residual, t.decision], charts.flatMap(({ name, summary }) =>
          summary.risks.map((risk) => [name, risk.componentLabel, risk.threatName ?? risk.id,
            String(risk.likelihood * risk.impact), risk.residualRisk ? String(risk.residualRisk.likelihood * risk.residualRisk.impact) : '–',
            [risk.acceptedBy, risk.acceptanceReason].filter(Boolean).join('\n') || '–',
          ])), { widths: { 3: 16, 4: 16 }, allowRowBreaks: true }));
      }
      if (requirements.length) {
        content.push(heading(t.requirements), dataTable([t.point, t.requirements, t.verification], requirements.map((requirement) => [
          requirementCode(requirement.number), requirement.title, requirement.verificationMethod || '–',
        ]), { widths: { 0: 18 }, allowRowBreaks: true }));
      }
      if (tests.length) {
        content.push(heading(t.tests), dataTable([t.diagrams, t.component, t.tests, t.status], tests.map((test) => [
          test.diagramName, test.componentLabel, test.title, t.testStatuses[test.status],
        ]), { widths: { 3: 26 }, allowRowBreaks: true }));
      }
      content.push({ text: `${t.sbom} · ${sboms.reduce((n, { components }) => n + components.length, 0)}\n${t.evidence} · ${evidence.filter(({ path }) => path).length}`, margin: [0, 10, 0, 0] });
      const documents = {
        dossierPdf: 'dossier.pdf',
        ...(annexII && { userInformation: 'annex-ii.pdf' }),
        ...(declaration && { declarationDraft: 'declaration-draft.pdf' }),
      };
      return {
        'dossier.json': releaseJson({ formatVersion: 1, ...dossier, language: lang, coverage, coverageCounts, documents, evidence }),
        [documents.dossierPdf]: await renderPdfBytes(pdfDocument(content, { info: { title: t.title, author: 'CyberRisk Canvas' } })),
        ...(annexII && documents.userInformation && { [documents.userInformation]: await renderPdfBytes(markdownDocument(annexII.markdown)) }),
        ...(declaration && documents.declarationDraft && { [documents.declarationDraft]: await renderPdfBytes(declarationDocument(declaration)) }),
      };
    },
  });
}
