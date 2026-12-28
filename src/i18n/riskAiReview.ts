import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI plausibility review', start: 'Check saved assessment',
  context: 'Shares saved ratings and rationales, the threat description, linked measures and decision evidence availability with the model.',
  limits: 'The review uses the saved assessment. Save edits in the form before checking them.',
  stale: 'The assessment or its review context changed. Run a fresh check before accepting suggestions.',
  tooLarge: 'This assessment has too much linked data for one AI review.',
  threat: 'Threat', measure: 'Measure', evidence: 'Decision evidence', residualEvidence: 'Residual assessment', acceptanceEvidence: 'Risk acceptance',
  noRating: 'No rating recorded', available: (count: number, total: number) => `${count} of ${total} linked files available`,
  areas: { rationale: 'Assessment rationale', treatment: 'Treatment', evidence: 'Decision evidence' },
};
const de: typeof en = {
  title: 'KI-Plausibilitätsprüfung', start: 'Gespeicherte Bewertung prüfen',
  context: 'Übermittelt gespeicherte Bewertungen und Begründungen, die Bedrohungsbeschreibung, verknüpfte Maßnahmen und die Verfügbarkeit von Entscheidungsnachweisen.',
  limits: 'Die Prüfung verwendet den gespeicherten Stand. Speichere Änderungen im Formular, bevor du sie prüfst.',
  stale: 'Die Bewertung oder ihre Datengrundlage wurde geändert. Starte vor dem Annehmen eine neue Prüfung.',
  tooLarge: 'Diese Bewertung hat zu viele verknüpfte Daten für eine einzelne KI-Prüfung.',
  threat: 'Bedrohung', measure: 'Maßnahme', evidence: 'Entscheidungsnachweise', residualEvidence: 'Restrisikobewertung', acceptanceEvidence: 'Risikoakzeptanz',
  noRating: 'Keine Bewertung erfasst', available: (count, total) => `${count} von ${total} verknüpften Dateien verfügbar`,
  areas: { rationale: 'Bewertungsbegründung', treatment: 'Risikobehandlung', evidence: 'Entscheidungsnachweise' },
};

export const useRiskAiReviewT = () => useLanguageStore((state) => state.lang === 'de' ? de : en);
