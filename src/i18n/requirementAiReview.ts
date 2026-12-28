import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI review', start: 'Check requirement', context: 'Shares the saved requirement text, linked test titles and results, and attachment availability.',
  limits: 'Review the suggestions before recording your decision. Open the linked files separately to verify their contents.',
  loading: 'Loading reviews…', generating: 'Checking…', history: 'Recent reviews', noReviews: 'No reviews yet.',
  pending: 'Awaiting decision', accepted: 'Accepted for follow-up', dismissed: 'Dismissed',
  stale: 'The requirement or its verification data changed. Run a fresh check before accepting suggestions.',
  failed: 'The review could not be completed. Try again.',
  invalid: 'Enter a review comment and choose a decision.',
  tooLarge: 'This requirement has too much linked data for one AI review.',
  invalidResponse: 'The model returned an unusable response. Try again.',
  unavailable: 'AI is unavailable in this deployment.',
  noPoints: 'The model returned no suggestions.',
  snapshot: 'Context used for this review', requirement: 'Requirement', test: 'Test',
  attachment: 'Attachment', available: 'Available', missing: 'Unavailable',
  comment: 'Review comment', accept: 'Accept suggestions', dismiss: 'Dismiss suggestions', nextStep: 'Suggested next step',
  areas: { criteria: 'Acceptance criteria', testCoverage: 'Test coverage', evidence: 'Evidence' },
};
const de: typeof en = {
  title: 'KI-Prüfung', start: 'Anforderung prüfen', context: 'Übermittelt den gespeicherten Anforderungstext, verknüpfte Testtitel und Ergebnisse sowie die Verfügbarkeit von Anhängen.',
  limits: 'Prüfe die Hinweise vor deiner Entscheidung. Öffne verknüpfte Dateien separat, um ihren Inhalt zu prüfen.',
  loading: 'Prüfungen werden geladen …', generating: 'Prüfung läuft …', history: 'Letzte Prüfungen', noReviews: 'Bisher gibt es keine Prüfungen.',
  pending: 'Entscheidung offen', accepted: 'Zur Weiterverfolgung angenommen', dismissed: 'Verworfen',
  stale: 'Die Anforderung oder ihre Nachweisdaten wurden geändert. Starte vor dem Annehmen eine neue Prüfung.',
  failed: 'Die Prüfung konnte nicht abgeschlossen werden. Versuche es erneut.',
  invalid: 'Gib einen Prüfkommentar ein und wähle eine Entscheidung.',
  tooLarge: 'Diese Anforderung hat zu viele verknüpfte Daten für eine einzelne KI-Prüfung.',
  invalidResponse: 'Die Modellantwort konnte nicht verarbeitet werden. Versuche es erneut.',
  unavailable: 'KI ist für diese Installation nicht verfügbar.',
  noPoints: 'Das Modell hat keine Hinweise geliefert.',
  snapshot: 'Datenstand dieser Prüfung', requirement: 'Anforderung', test: 'Test',
  attachment: 'Anhang', available: 'Verfügbar', missing: 'Nicht verfügbar',
  comment: 'Prüfkommentar', accept: 'Hinweise annehmen', dismiss: 'Hinweise verwerfen', nextStep: 'Vorgeschlagener nächster Schritt',
  areas: { criteria: 'Akzeptanzkriterien', testCoverage: 'Testabdeckung', evidence: 'Nachweise' },
};
export function useRequirementAiReviewT() {
  const lang = useLanguageStore((state) => state.lang);
  return { t: lang === 'de' ? de : en, lang };
}
