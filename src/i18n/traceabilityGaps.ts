import { useLanguageStore } from '@/store/languageStore';
import type { TraceabilityGapKind } from '@/utils/traceabilityGaps';

const en = {
  title: 'Traceability gaps',
  scope: 'Links and evidence for this diagram in the working version.',
  kind: 'Gap',
  entry: 'Affected entry',
  details: 'Details',
  component: 'Component',
  filter: 'Filter by gap',
  all: 'All gaps',
  count: (shown: number, total: number) => `${shown} of ${total} gaps`,
  empty: 'No gaps found in the entries checked.',
  kinds: {
    'threat-without-risk': 'Threat without a risk rating',
    'high-risk-without-measure': 'High or critical risk without a measure',
    'risk-without-test': 'Risk without a linked test',
    'requirement-without-measure': 'Requirement without a measure in this diagram',
    'measure-without-evidence': 'Measure without evidence',
    'implemented-without-verification': 'Implemented measure awaiting verification',
  } satisfies Record<TraceabilityGapKind, string>,
};

const de: typeof en = {
  title: 'Lücken in der Nachweiskette',
  scope: 'Verknüpfungen und Nachweise für dieses Diagramm in der Arbeitsversion.',
  kind: 'Lücke',
  entry: 'Betroffener Eintrag',
  details: 'Details',
  component: 'Komponente',
  filter: 'Nach Lücke filtern',
  all: 'Alle Lücken',
  count: (shown, total) => `${shown} von ${total} Lücken`,
  empty: 'In den ausgewerteten Einträgen wurden keine Lücken gefunden.',
  kinds: {
    'threat-without-risk': 'Bedrohung ohne Risikobewertung',
    'high-risk-without-measure': 'Hohes oder kritisches Risiko ohne Maßnahme',
    'risk-without-test': 'Risiko ohne verknüpften Test',
    'requirement-without-measure': 'Anforderung ohne Maßnahme in diesem Diagramm',
    'measure-without-evidence': 'Maßnahme ohne Nachweis',
    'implemented-without-verification': 'Umgesetzte Maßnahme ohne abgeschlossene Verifizierung',
  },
};

export function useTraceabilityGapsT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
