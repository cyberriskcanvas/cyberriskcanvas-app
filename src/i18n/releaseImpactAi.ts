import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI summary of changes', start: 'Summarize follow-up items',
  context: 'Shares release numbers, checklist counts and up to 30 follow-up items with review states. Evidence names and review comments stay in Canvas.',
  limits: 'Check the referenced items before recording your decision. The checklist remains the source for review status.',
  compared: (count: number, total: number) => `Based on ${count} of ${total} follow-up items.`,
  stale: 'The release checklist changed. Generate a fresh summary before accepting it.',
  show: 'Show checklist item', areas: { changes: 'Changes and their effects', openWork: 'Open follow-up' },
};
const de: typeof en = {
  title: 'KI-Zusammenfassung der Änderungen', start: 'Prüfpunkte zusammenfassen',
  context: 'Übermittelt Release-Nummern, Anzahlen und bis zu 30 Prüfpunkte mit Prüfstatus. Nachweisnamen und Prüfkommentare bleiben in Canvas.',
  limits: 'Prüfe die referenzierten Punkte vor deiner Entscheidung. Der Prüfstatus ergibt sich aus der Prüfliste.',
  compared: (count, total) => `${count} von ${total} Prüfpunkten als Grundlage verwendet.`,
  stale: 'Die Release-Prüfliste wurde geändert. Erstelle vor der Annahme eine neue Zusammenfassung.',
  show: 'Prüfpunkt anzeigen', areas: { changes: 'Änderungen und Auswirkungen', openWork: 'Offene Prüfpunkte' },
};
export const useReleaseImpactAiT = () => useLanguageStore((state) => state.lang === 'de' ? de : en);
