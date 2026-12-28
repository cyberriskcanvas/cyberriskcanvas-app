import { useLanguageStore } from '@/store/languageStore';

const en = {
  analysis: 'AI threat analysis', cwe: 'AI: CWE suggestions', iec: 'AI: IEC 62443 priorities',
  suggestCwe: 'Suggest CWEs', suggest: 'Suggest', start: 'Start analysis', retry: 'Try again', close: 'Close',
  loading: 'Generating suggestions…', checking: 'Checking model configuration…',
  unavailable: 'AI is unavailable in this deployment.',
  failed: 'The model request failed. Try again or contact your administrator.',
  invalidInput: 'The model needs a valid component or diagram context within the request limits.',
  invalidResponse: 'The model returned an unusable response. Try again.',
  empty: 'The model returned no suggestions.',
  model: (provider: string, model: string) => `Model: ${provider} · ${model}`,
  privateModel: 'Configured endpoint', provider: 'Anthropic',
  cweContext: 'Shares the component name, type and description with the configured model.',
  iecContext: 'Shares the component name, type and target security level with the configured model.',
  analysisContext: (count: number) => `Shares the diagram name and context from ${count} components, including asset and threat names.`,
  draftNote: 'Saved drafts can be confirmed or rejected in the risk assessment.',
  addDraft: 'Save draft', addAll: 'Save all as drafts', saved: 'Draft saved', affects: 'Components',
  suggestions: 'Suggested threats', targetChanged: 'A suggested component is no longer available. Run the analysis again.',
};
const de: typeof en = {
  analysis: 'KI-Bedrohungsanalyse', cwe: 'KI: CWE-Vorschläge', iec: 'KI: IEC-62443-Prioritäten',
  suggestCwe: 'CWEs vorschlagen', suggest: 'Vorschlagen', start: 'Analyse starten', retry: 'Erneut versuchen', close: 'Schließen',
  loading: 'Vorschläge werden erstellt …', checking: 'Modellkonfiguration wird geprüft …',
  unavailable: 'KI ist für diese Installation nicht verfügbar.',
  failed: 'Die Modellabfrage ist fehlgeschlagen. Versuche es erneut oder wende dich an die Administration.',
  invalidInput: 'Die Anfrage braucht gültige Komponentendaten oder ein gültiges Diagramm innerhalb der Größenlimits.',
  invalidResponse: 'Die Modellantwort konnte nicht verarbeitet werden. Versuche es erneut.',
  empty: 'Das Modell hat keine Vorschläge geliefert.',
  model: (provider, model) => `Modell: ${provider} · ${model}`,
  privateModel: 'Konfigurierter Endpunkt', provider: 'Anthropic',
  cweContext: 'Übermittelt Name, Typ und Beschreibung der Komponente an das konfigurierte Modell.',
  iecContext: 'Übermittelt Name, Typ und Ziel-Sicherheitslevel der Komponente an das konfigurierte Modell.',
  analysisContext: (count) => `Übermittelt den Diagrammnamen und Angaben zu ${count} Komponenten, darunter Namen von Assets und Bedrohungen.`,
  draftNote: 'Gespeicherte Entwürfe lassen sich in der Risikobewertung bestätigen oder ablehnen.',
  addDraft: 'Entwurf speichern', addAll: 'Alle als Entwurf speichern', saved: 'Entwurf gespeichert', affects: 'Komponenten',
  suggestions: 'Vorgeschlagene Bedrohungen', targetChanged: 'Eine vorgeschlagene Komponente ist nicht mehr verfügbar. Starte die Analyse erneut.',
};
export const useAiT = () => useLanguageStore((state) => state.lang === 'de' ? de : en);
