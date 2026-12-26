import type { Content } from 'pdfmake/interfaces';
import { ANNEX_VII_POINTS } from '@/data/annexVII';
import type { AnnexViiRow } from './docGenerators';
import { checklistMappings, type CraChecklist } from '@/lib/craChecklist';
import { renderOperatingProfileText, type OperatingProfile } from '@/lib/protectionProfile';
import { modelCheckTranslations } from '@/i18n/modelCheck';
import type { Finding } from './modelCheck';
import type { DiagramSummary } from './aggregateDiagram';
import type { Measure } from '@/types';
import { generateStatementOfApplicability } from '@/data/tr03183h';
import { BRAND, MM, PAGE_WIDTH, WHITE, dataTable, downloadPdf, note, pdfDocument, section, type Cell } from './pdf';
import { calcRiskLevel } from './riskAssessment';
import { riskAcceptanceState } from './riskPlanning';
import { riskTreatmentLinkLabel } from './riskTreatment';
import { riskAssessmentEnglish } from '@/i18n/riskAssessment';
import { verificationEnglish } from '@/i18n/verification';
import { securityRequirementsEnglish } from '@/i18n/securityRequirements';
import { requirementCode, risksByRequirement, type ProductSecurityRequirement } from './productSecurityRequirements';
import { requirementVerificationIndex, requirementVerificationLinks, type RequirementVerificationData } from './requirementVerification';

export interface PdfMethod {
  /** The project is also assessed against IEC 62443: scores, the IEC page and the SL column are part of the report. */
  iec62443: boolean;
  /** Threats come from the wizard's template draft, confirmed by the team. */
  templateBased: boolean;
  /** Suggestions of the guided TARA nobody confirmed; they are not part of the figures. */
  unconfirmed: { threats: number; assets: number };
}

export interface PdfModelCheck {
  open: Finding[];
  covered?: Finding[];
  dismissed: Array<{ finding: Finding; reason: string }>;
}

const RISK_COLOR: Record<string, string> = { critical: '#dc2626', high: '#f97316', medium: '#eab308', low: '#22c55e', negligible: '#6b7280' };
const pct = (v: number | null, empty = 'N/A') => (v !== null ? `${v}%` : empty);
const count = (v: unknown) => String((v as unknown[] | undefined)?.length ?? 0);

function evidenceSummary({ evidenceLink, evidenceFiles }: Pick<Measure, 'evidenceLink' | 'evidenceFiles'>): string {
  return [evidenceLink?.trim(), ...(evidenceFiles ?? []).map((file) => file.name)].filter(Boolean).join('\n') || '-';
}

export async function exportPdf(
  diagramName: string,
  summary: DiagramSummary,
  method?: PdfMethod,
  craChecklist: CraChecklist = {},
  modelCheck?: PdfModelCheck,
  annexVii?: AnnexViiRow[],
  operatingProfile?: OperatingProfile | null,
  requirements: ProductSecurityRequirement[] = [],
  requirementVerification: RequirementVerificationData = { tests: [], evidence: [] },
): Promise<void> {
  const iec = method?.iec62443 === true;
  const date = new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' });
  let sectionNo = 0;
  const heading = (text: string) => section(`${++sectionNo}. ${text}`);

  // ─── Cover page ──────────────────────────────────────────────────────────────
  const critHigh = (summary.riskCounts['critical'] ?? 0) + (summary.riskCounts['high'] ?? 0);
  const stats = [
    [`Components: ${summary.components.length}`, `Assets: ${summary.assets.length}`],
    [`Threats: ${summary.threats.length}`, `Total Risks: ${summary.risks.length}`],
    [`Critical/High Risks: ${critHigh}`, `Measures: ${summary.measures.length}`],
    iec ? [`IEC 62443: ${pct(summary.globalScore, '-')}`, `CRA: ${pct(summary.craGlobalScore, '-')}`] : [`CRA: ${pct(summary.craGlobalScore, '-')}`, ''],
  ];
  const openUnconfirmed = method ? method.unconfirmed.threats + method.unconfirmed.assets : 0;
  const cover: Content[] = [
    { text: 'Risk Assessment Report', fontSize: 28, bold: true, color: WHITE, margin: [0, 40, 0, 0] },
    { text: diagramName, fontSize: 14, color: WHITE, margin: [0, 6, 0, 70] },
    { text: `Generated: ${date}`, margin: [0, 0, 0, 3] },
    { text: 'Tool: CyberRisk Canvas', margin: [0, 0, 0, 3] },
    ...(iec ? [{ text: `IEC 62443 Compliance Score: ${pct(summary.globalScore)}`, margin: [0, 0, 0, 3] as [number, number, number, number] }] : []),
    { text: `CRA Compliance Score: ${pct(summary.craGlobalScore)}`, margin: [0, 0, 0, 3] },
    ...(method ? [{
      text: `Method: ${method.templateBased ? 'TARA from a template-based draft, confirmed by the team' : 'Manual TARA'}` +
        (openUnconfirmed > 0 ? ` - ${method.unconfirmed.threats} threats and ${method.unconfirmed.assets} assets not yet confirmed, not included in the figures` : ''),
      margin: [0, 0, 0, 3] as [number, number, number, number],
    }] : []),
    {
      margin: [0, 24, 0, 0],
      table: {
        widths: ['*'],
        body: [[{
          stack: [
            { text: 'Executive Summary', fontSize: 11, bold: true, margin: [0, 0, 0, 8] },
            ...stats.map(([left, right]): Content => ({ columns: [{ text: left, width: '*' }, { text: right, width: '*' }], fontSize: 9, margin: [0, 0, 0, 5] })),
          ],
          margin: [6, 6, 6, 4],
        }]],
      },
      layout: { fillColor: () => '#eef2ff', hLineWidth: () => 0, vLineWidth: () => 0 },
    },
  ];

  // ─── Sections, one per page ──────────────────────────────────────────────────
  const components: Content[] = [
    ...heading('System Components'),
    summary.components.length === 0
      ? note('No components defined.')
      : dataTable(
          iec ? ['Component', 'Type', 'SL-T', 'Assets', 'Threats', 'Risks', 'Measures'] : ['Component', 'Type', 'Assets', 'Threats', 'Risks', 'Measures'],
          summary.components.map((c) => [
            String(c.label), c.type,
            ...(iec ? [String(c.data.securityLevel ?? '-')] : []),
            count(c.data.assets), count(c.data.threats), count(c.data.risks), count(c.data.measures),
          ]),
        ),
  ];

  const threats: Content[] = [
    ...heading('Threat Analysis'),
    summary.threats.length === 0
      ? note('No threats defined.')
      : dataTable(
          ['Component', 'Threat Name', 'STRIDE', 'CWE-ID', 'Description'],
          summary.threats.map((t) => [t.componentLabel, t.name, t.stride, t.cweId ?? '-', t.description ?? '-']),
          { fontSize: 7.5, widths: { 4: 55 } },
        ),
  ];

  const risks: Content[] = [
    ...heading('Risk Assessment'),
    summary.risks.length === 0
      ? note('No risks defined.')
      : dataTable(
          ['Component', 'Linked Threat', 'Likelihood', 'Impact', 'Score', 'Level', 'Status'],
          summary.risks.map((r): Cell[] => {
            const acceptance = riskAcceptanceState(r);
            const source = r.acceptedByProfile ? 'protection zone' : r.acceptedBy;
            const decision = acceptance === 'expired' ? `Acceptance expired (valid until ${r.acceptanceExpiresOn})` : `Accepted (${source})`;
            const status = acceptance === 'none' ? r.status : [decision, r.acceptanceReason].filter(Boolean).join(' · ');
            return [
              r.componentLabel, r.threatName ?? '-', String(r.likelihood), String(r.impact), String(r.likelihood * r.impact),
              { text: r.level.toUpperCase(), color: RISK_COLOR[r.level.toLowerCase()], bold: RISK_COLOR[r.level.toLowerCase()] !== undefined },
              status,
            ];
          }),
          { fontSize: 7.5 },
        ),
  ];

  const linkedRisksForReport = summary.risks.filter(({ treatment }) => treatment.assets.length || treatment.measures.length);
  if (linkedRisksForReport.length > 0) {
    risks.push(
      { text: riskAssessmentEnglish.treatment.links, fontSize: 10, bold: true, margin: [0, 12, 0, 4] },
      dataTable(
        ['Component', 'Linked Threat', riskAssessmentEnglish.views.assets, riskAssessmentEnglish.views.measures],
        linkedRisksForReport.map(({ id, componentLabel, threatName, treatment }) => [
          componentLabel, threatName ?? id,
          ...(['assets', 'measures'] as const).map((kind) =>
            treatment[kind].map((link) => riskTreatmentLinkLabel(link, riskAssessmentEnglish.treatment.missingAsset)).join('\n') || '—'),
        ]),
        { fontSize: 7.5, allowRowBreaks: true },
      ),
    );
  }

  const assessedResidualRisks = summary.risks.flatMap((risk) => risk.residualRisk
    ? [{ risk, assessment: risk.residualRisk }]
    : []);
  if (assessedResidualRisks.length) {
    risks.push(...heading('Residual Risk'), dataTable(
      ['Component', 'Linked Threat', 'Rating', 'Justification', 'Assessment'],
      assessedResidualRisks.map(({ risk, assessment }) => [
        risk.componentLabel, risk.threatName ?? '-',
        `${calcRiskLevel(assessment.likelihood, assessment.impact).toUpperCase()} (L${assessment.likelihood} × I${assessment.impact})`,
        assessment.rationale, `${assessment.assessedBy}\n${assessment.assessedAt.slice(0, 10)}`,
      ]),
      { fontSize: 7.5, widths: { 3: 150 } },
    ));
  }

  const iecSection: Content[] = iec ? [
    ...heading('IEC 62443 Compliance'),
    summary.compliance.length === 0
      ? note('No Security Levels assigned to components.')
      : dataTable(
          ['Component', 'SL-T', 'Part', 'Score', 'Compliant', 'Partial', 'Non-Compliant', 'Total Req.'],
          summary.compliance.map((c) => [c.componentLabel, `SL-${c.sl}`, `IEC 62443-${c.part}`, `${c.score}%`, String(c.compliant), String(c.partial), String(c.nonCompliant), String(c.total)]),
        ),
  ] : [];

  const cra: Content[] = [
    ...heading('CRA Compliance (EU 2024/2847)'),
    summary.craCompliance.length === 0
      ? note('No CRA mappings defined for any component.')
      : dataTable(
          ['Component', 'Score', 'Compliant', 'Partial', 'Non-Compliant'],
          summary.craCompliance.map((c) => [c.componentLabel, `${c.score}%`, String(c.compliant), String(c.partial), String(c.nonCompliant)]),
        ),
  ];

  const linkedRisks = risksByRequirement(summary.risks);
  const verificationIndex = requirementVerificationIndex(requirementVerification);
  const requirementLinks = requirements.flatMap((requirement) => {
    const code = requirementCode(requirement.number);
    const links = requirementVerificationLinks(requirement, verificationIndex);
    return [
      ...links.tests.map(({ label, status }) => [
        code, securityRequirementsEnglish.linkedTests, label, status ? verificationEnglish.testStatuses[status] : '-',
      ]),
      ...links.evidence.map(({ label, status }) => [
        code, securityRequirementsEnglish.linkedEvidence, label,
        status === 'missing' ? securityRequirementsEnglish.missingLinkedEvidence : securityRequirementsEnglish.availableEvidence,
      ]),
    ];
  });
  const requirementRegister: Content[] = requirements.length ? [
    ...heading('Product Security Requirements'),
    dataTable(
      ['ID', 'Requirement', 'Rationale and References', 'Acceptance Criteria', securityRequirementsEnglish.verificationMethod],
      requirements.map((requirement) => [
        requirementCode(requirement.number),
        [
          requirement.title,
          `${securityRequirementsEnglish.owner} · ${requirement.owner || securityRequirementsEnglish.unassigned}`,
          securityRequirementsEnglish.implementationStatuses[requirement.implementationStatus],
          requirement.archived ? 'Archived' : 'Active',
          ...(linkedRisks.has(requirement.id) ? [
            securityRequirementsEnglish.diagramRisks,
            ...(linkedRisks.get(requirement.id) ?? []).map((risk) => `${risk.componentLabel} · ${risk.threatName ?? risk.id}`),
          ] : []),
        ].join('\n'),
        [requirement.rationale, requirement.references].filter(Boolean).join('\n') || '-',
        requirement.acceptanceCriteria,
        requirement.verificationMethod || '-',
      ]),
      { fontSize: 7.5, widths: { 0: 14, 1: 34, 3: 46 }, allowRowBreaks: true },
    ),
    ...(requirementLinks.length ? [
      { text: securityRequirementsEnglish.verificationLinks, fontSize: 10, bold: true, margin: [0, 12, 0, 4] as [number, number, number, number] },
      dataTable(
        ['ID', securityRequirementsEnglish.linkType, securityRequirementsEnglish.linkedItem, securityRequirementsEnglish.linkStatus],
        requirementLinks,
        { fontSize: 7.5, widths: { 0: 14, 1: 33, 3: 42 }, allowRowBreaks: true },
      ),
    ] : []),
  ] : [];

  const measures: Content[] = [
    ...heading('Security Measures'),
    summary.measures.length === 0
      ? note('No measures defined.')
      : dataTable(
          ['Component', 'Measure', 'Status', 'Owner', 'Due Date', 'Evidence / Accepted By'],
          summary.measures.map((m) => [m.componentLabel, m.title, m.status, m.owner ?? '-', m.dueDate ?? '-', m.riskAccepted ? `Accepted by: ${m.acceptedBy ?? '-'}` : evidenceSummary(m)]),
          { fontSize: 7.5, widths: { 5: 50 } },
        ),
  ];

  const traceability: Content[] = [
    ...heading('Traceability Matrix'),
    summary.traceabilityRows.length === 0
      ? note('No measures defined.')
      : dataTable(
          ['Component', 'Threat', 'Risk Level', 'Measure', 'Evidence / Accepted By', 'Verification', 'Complete'],
          summary.traceabilityRows.map((r): Cell[] => [
            r.componentLabel, r.threatName, r.riskLevel.toUpperCase(),
            [r.measureTitle, ...r.requirements.map(({ requirement }) => requirement
              ? `${requirementCode(requirement.number)}${requirement.archived ? ' (archived)' : ''}`
              : 'Unknown requirement')].join('\n'),
            r.riskAccepted ? `Risk accepted by ${r.acceptedBy ?? '-'}` : evidenceSummary(r),
            [
              verificationEnglish.statuses[r.verification.status],
              ...r.verification.tests.map((test) => [
                test.status === 'missing' ? verificationEnglish.deletedTest : test.title,
                verificationEnglish.testStatuses[test.status],
                test.requirementId, test.ciSource ? `CI ${test.ciSource.toUpperCase()}` : undefined,
              ].filter(Boolean).join(' · ')),
            ].join('\n'),
            { text: r.complete ? 'Yes' : 'No', color: r.complete ? '#22c55e' : '#ef4444', bold: true, alignment: 'center' },
          ]),
          { fontSize: 7, widths: { 4: 75, 5: 110, 6: 33 } },
        ),
  ];

  const assets: Content[] = [
    ...heading('Asset Register (BSI TR-03183-1)'),
    summary.assets.length === 0
      ? note('No assets defined.')
      : dataTable(
          ['Component', 'Asset Name', 'Category', 'C', 'I', 'A', 'Max Imp.', 'Description'],
          summary.assets.map((a) => {
            const [c, i, av] = [a.confidentiality ?? 1, a.integrity ?? 1, a.availability ?? 1];
            return [a.componentLabel, a.name, a.category, String(c), String(i), String(av), String(Math.max(c, i, av)), a.description ?? '-'];
          }),
          { fontSize: 7.5 },
        ),
  ];

  const allMappings = summary.components.flatMap((c) => (c.data.cra ?? []) as Array<{ requirementId: string; status: 'compliant' | 'partial' | 'non-compliant' | 'not-applicable'; notes?: string }>);
  const soaRows = generateStatementOfApplicability([...checklistMappings(craChecklist), ...allMappings]);
  const soa: Content[] = [
    ...heading('CRA Statement of Applicability (BSI TR-03183-H)'),
    dataTable(
      ['ID', 'Title', 'CRA Ref.', 'Applicable', 'Status', 'Justification / Evidence'],
      soaRows.map((r) => [r.requirementId, r.title, r.craRef, r.applicable ? 'Yes' : 'No', r.status, r.justification ?? r.evidence ?? '-']),
      { fontSize: 6.5, widths: { 1: 40, 5: 50 }, padding: 1.5 },
    ),
  ];

  const coverage = { dossier: 'In this dossier', provided: 'Provided', partial: 'Partly' } as Record<string, string>;
  const annex: Content[] = [
    ...heading('CRA Annex VII - Technical Documentation Coverage'),
    { ...note('This dossier covers parts of the technical documentation required by Annex VII. Points marked "supply separately" must be added by the manufacturer.', 8), margin: [0, 0, 0, 8] },
    dataTable(
      ['Point', 'Required content', 'Coverage', 'Where / what to add'],
      (annexVii ?? ANNEX_VII_POINTS.map((p) => ({ point: p, state: p.coverage, detail: p.where }))).map((r) => [r.point.point, r.point.content, coverage[r.state] ?? 'Supply separately', r.detail]),
      { fontSize: 7, widths: { 0: 12, 1: 60, 2: 25 }, padding: 1.5 },
    ),
  ];

  const envSection: Content[] = operatingProfile
    ? [
        ...heading('Operating Environment & Security Assumptions'),
        { text: renderOperatingProfileText(operatingProfile, 'en'), fontSize: 9, lineHeight: 1.4, margin: [0, 0, 0, 8] },
      ]
    : [];

  let archCheck: Content[] = [];
  if (modelCheck) {
    const mc = modelCheckTranslations.en;
    const coveredList = modelCheck.covered ?? [];
    const row = (f: Finding, status: string) => [f.ruleId, mc.panel.severity[f.severity], mc.rules[f.ruleId].title(f.params), [...f.craRefs, ...f.iecRefs].join(', '), status];
    archCheck = [
      ...heading('Architecture Check'),
      { ...note('Rule-based check of the architecture model. Open findings are not yet addressed; covered findings rely on documented protection-zone assumptions; dismissed findings carry the recorded reason.', 8), margin: [0, 0, 0, 8] },
      modelCheck.open.length === 0 && coveredList.length === 0 && modelCheck.dismissed.length === 0
        ? note('No findings.', 8)
        : dataTable(
            ['Rule', 'Severity', 'Finding', 'Requirements', 'Status / reason'],
            [
              ...modelCheck.open.map((f) => row(f, 'Open')),
              ...coveredList.map((f) => row(f, `Covered by protection zone${f.coveredBy?.zoneLabel ? ` (${f.coveredBy.zoneLabel})` : ''}`)),
              ...modelCheck.dismissed.map(({ finding, reason }) => row(finding, `Dismissed: ${reason}`)),
            ],
            { fontSize: 7, widths: { 0: 11, 1: 15, 2: 70, 3: 32 }, padding: 1.5 },
          ),
    ];
  }

  const definition = pdfDocument(
    [...cover, ...envSection, ...components, ...threats, ...risks, ...iecSection, ...cra, ...requirementRegister, ...measures, ...traceability, ...assets, ...soa, ...annex, ...archCheck],
    {
      pageMargins: [40, 56, 40, 40],
      defaultStyle: { font: 'Roboto', fontSize: 10, color: '#111827' },
      // brand bar with the page number on every page but the cover, which has the large band
      background: (page: number) => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: PAGE_WIDTH, h: page === 1 ? 60 * MM : 12 * MM, color: BRAND }] }),
      header: (page: number, pages: number) => (page === 1 ? null : {
        columns: [{ text: 'CyberRisk Canvas - Risk Assessment Report', width: '*' }, { text: `Page ${page} / ${pages}`, alignment: 'right', width: 'auto' }],
        color: WHITE, fontSize: 8, margin: [28, 12, 28, 0],
      }),
    },
  );
  return downloadPdf(definition, `CRA-${diagramName.replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
