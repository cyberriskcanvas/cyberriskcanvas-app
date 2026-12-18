import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Risk assessment',
  views: { risks: 'Risks', threats: 'Threats', measures: 'Measures', assets: 'Assets' },
  columns: { component: 'Component', risk: 'Threat', threat: 'Threat', measure: 'Measure', asset: 'Asset', rating: 'Risk rating', status: 'Status', owner: 'Owner', dueDate: 'Due date', category: 'Category' },
  levels: { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', negligible: 'Negligible' },
  status: { open: 'Open', 'in-progress': 'In progress', mitigated: 'Mitigated', 'risk-accepted': 'Accepted' },
  draft: 'Suggested',
  assessed: 'Assessed',
  needsRating: 'Needs rating',
  search: 'Search assessment',
  empty: 'There are no entries in this diagram yet.',
  noMatches: 'No entries match your search.',
  openInCanvas: 'Open in canvas',
};

const de: typeof en = {
  title: 'Risikobewertung',
  views: { risks: 'Risiken', threats: 'Bedrohungen', measures: 'Maßnahmen', assets: 'Schutzobjekte' },
  columns: { component: 'Komponente', risk: 'Bedrohung', threat: 'Bedrohung', measure: 'Maßnahme', asset: 'Schutzobjekt', rating: 'Risikostufe', status: 'Status', owner: 'Verantwortlich', dueDate: 'Fällig am', category: 'Kategorie' },
  levels: { critical: 'Kritisch', high: 'Hoch', medium: 'Mittel', low: 'Niedrig', negligible: 'Vernachlässigbar' },
  status: { open: 'Offen', 'in-progress': 'In Arbeit', mitigated: 'Gemindert', 'risk-accepted': 'Akzeptiert' },
  draft: 'Vorgeschlagen',
  assessed: 'Bewertet',
  needsRating: 'Bewertung offen',
  search: 'Risikobewertung durchsuchen',
  empty: 'In diesem Diagramm gibt es noch keine Einträge.',
  noMatches: 'Keine Einträge entsprechen der Suche.',
  openInCanvas: 'Im Canvas öffnen',
};

export function useRiskAssessmentT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
