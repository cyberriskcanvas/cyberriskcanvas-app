import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Risk assessment history', open: 'History', loading: 'Loading history…',
  refresh: 'Refresh history', more: 'Load older entries', failed: 'The history could not be loaded.',
  empty: 'No assessment changes recorded yet.',
  hint: 'Changes appear after the diagram is saved. The history starts when this feature is enabled.',
  added: 'Risk added', removed: 'Risk removed', updated: 'Assessment changed',
  absent: 'No rating', before: 'Before', after: 'After',
};

const de: typeof en = {
  title: 'Verlauf der Risikobewertung', open: 'Verlauf', loading: 'Verlauf wird geladen …',
  refresh: 'Verlauf aktualisieren', more: 'Ältere Einträge laden', failed: 'Der Verlauf konnte nicht geladen werden.',
  empty: 'Bisher sind keine Bewertungsänderungen erfasst.',
  hint: 'Änderungen erscheinen nach dem Speichern des Diagramms. Der Verlauf beginnt mit Einführung dieser Funktion.',
  added: 'Risiko angelegt', removed: 'Risiko entfernt', updated: 'Bewertung geändert',
  absent: 'Keine Bewertung', before: 'Vorher', after: 'Nachher',
};

export function useRiskAssessmentHistoryT() {
  const lang = useLanguageStore((state) => state.lang);
  return { t: lang === 'de' ? de : en, lang };
}
