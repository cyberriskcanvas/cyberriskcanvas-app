import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI test drafts',
  context: 'Shares the selected requirement, its acceptance criteria and verification method, and the component name and type.',
  requirement: 'Product security requirement', selectRequirement: 'Select a requirement',
  generate: 'Draft test cases', generating: 'Drafting…', empty: 'The model returned no usable test cases.',
  candidate: 'Test case draft', testTitle: 'Test title', precondition: 'Preconditions', steps: 'Steps, one per line',
  expectedResult: 'Expected result', adopt: 'Save as manual test', adopted: 'Saved as an untested manual test.',
  failed: 'The draft could not be completed. Try again.',
  invalid: 'Enter a title, one to ten short steps, and an expected result.',
  invalidResponse: 'The model returned an unusable response. Try again.',
  stale: 'The requirement, component or working version changed. Generate a fresh draft before saving.',
  unavailable: 'AI is unavailable in this deployment.', capacity: 'This component already has the maximum number of tests.',
  snapshot: 'Requirement used for this draft', origin: (code: string, revision: number) => `From ${code}, revision ${revision}`,
  review: (name: string, time: string) => `Reviewed by ${name} · ${time}`,
};
const de: typeof en = {
  title: 'KI-Testfallentwürfe',
  context: 'Übermittelt die ausgewählte Anforderung, ihre Akzeptanzkriterien und Prüfmethode sowie Name und Typ der Komponente.',
  requirement: 'Produktsicherheitsanforderung', selectRequirement: 'Anforderung auswählen',
  generate: 'Testfälle entwerfen', generating: 'Entwürfe werden erstellt …', empty: 'Das Modell hat keine verwendbaren Testfälle geliefert.',
  candidate: 'Testfallentwurf', testTitle: 'Testtitel', precondition: 'Voraussetzungen', steps: 'Schritte, einer pro Zeile',
  expectedResult: 'Erwartetes Ergebnis', adopt: 'Als manuellen Test speichern', adopted: 'Als manueller Test mit offenem Ergebnis gespeichert.',
  failed: 'Der Entwurf konnte nicht abgeschlossen werden. Versuche es erneut.',
  invalid: 'Gib einen Titel, ein bis zehn kurze Schritte und ein erwartetes Ergebnis ein.',
  invalidResponse: 'Die Modellantwort konnte nicht verarbeitet werden. Versuche es erneut.',
  stale: 'Anforderung, Komponente oder Arbeitsversion wurde geändert. Erstelle vor dem Speichern einen neuen Entwurf.',
  unavailable: 'KI ist für diese Installation nicht verfügbar.', capacity: 'Diese Komponente hat bereits die maximale Anzahl an Tests.',
  snapshot: 'Anforderung für diesen Entwurf', origin: (code, revision) => `Aus ${code}, Revision ${revision}`,
  review: (name, time) => `Geprüft von ${name} · ${time}`,
};

export function useSecurityTestDraftT() {
  const lang = useLanguageStore((state) => state.lang);
  return { t: lang === 'de' ? de : en, lang };
}
