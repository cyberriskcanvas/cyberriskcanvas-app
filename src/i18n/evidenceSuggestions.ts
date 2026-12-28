import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI evidence suggestions', start: 'Suggest evidence', generating: 'Checking file names…',
  context: 'Shares the saved requirement, acceptance criteria, verification method and up to 30 unlinked file names from this product.',
  limits: 'Open each file to check whether it supports the requirement. Selected files are linked when you save the requirement.',
  compared: (count: number, total: number) => `Compared ${count} of ${total} available unlinked files.`,
  empty: 'No suitable files were suggested.', selected: 'Selected',
  select: 'Select file', selectNamed: (name: string) => `Select ${name}`,
  stale: 'The saved requirement changed. Reopen it before requesting suggestions.',
  invalid: 'The selected requirement could not be checked.',
  failed: 'The suggestions could not be loaded. Try again.',
  invalidResponse: 'The model returned an unusable response. Try again.',
  unavailable: 'AI is unavailable in this deployment.',
};
const de: typeof en = {
  title: 'KI-Nachweisvorschläge', start: 'Nachweise vorschlagen', generating: 'Dateinamen werden geprüft …',
  context: 'Übermittelt die gespeicherte Anforderung, Akzeptanzkriterien, Prüfmethode und bis zu 30 unverknüpfte Dateinamen aus diesem Produkt.',
  limits: 'Öffne die Dateien, um zu prüfen, ob sie die Anforderung belegen. Ausgewählte Dateien werden beim Speichern der Anforderung verknüpft.',
  compared: (count, total) => `${count} von ${total} verfügbaren unverknüpften Dateien verglichen.`,
  empty: 'Es wurden keine passenden Dateien vorgeschlagen.', selected: 'Ausgewählt',
  select: 'Datei auswählen', selectNamed: (name) => `${name} auswählen`,
  stale: 'Die gespeicherte Anforderung wurde geändert. Öffne sie erneut, bevor du Vorschläge anfragst.',
  invalid: 'Die ausgewählte Anforderung konnte nicht geprüft werden.',
  failed: 'Die Vorschläge konnten nicht geladen werden. Versuche es erneut.',
  invalidResponse: 'Die Modellantwort konnte nicht verarbeitet werden. Versuche es erneut.',
  unavailable: 'KI ist für diese Installation nicht verfügbar.',
};

export function useEvidenceSuggestionsT() {
  const lang = useLanguageStore((state) => state.lang);
  return { t: lang === 'de' ? de : en, lang };
}
