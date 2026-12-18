import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Verification',
  tests: 'Security tests',
  edit: 'Link tests',
  noTests: 'This component has no security tests.',
  openTests: 'Open security tests',
  deleteTest: 'Delete test',
  deletedTest: 'Deleted test',
  removeMissing: 'Saving removes links to tests that have been deleted.',
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  statuses: {
    'not-applicable': 'Not applicable', unlinked: 'No tests linked', pending: 'Pending verification',
    verified: 'Verified', failed: 'Failed', missing: 'Test link missing',
  },
  testStatuses: { untested: 'Untested', passed: 'Passed', failed: 'Failed', missing: 'Missing' },
  invalid: 'Check the test selection.',
  failed: 'The change could not be saved. Try again.',
  saved: 'Test links saved.',
  testsSaved: 'Security tests saved.',
  conflict: 'This entry changed in another session. The latest values are shown.',
  missing: 'This entry no longer exists. Reload the diagram.',
  'tests-changed': 'A selected test was removed. Reload the diagram and update the links.',
  'version-changed': 'The product version changed. Reload the diagram to continue editing.',
};

const de: typeof en = {
  title: 'Verifizierung',
  tests: 'Sicherheitstests',
  edit: 'Tests zuordnen',
  noTests: 'Für diese Komponente sind noch keine Sicherheitstests vorhanden.',
  openTests: 'Sicherheitstests öffnen',
  deleteTest: 'Test löschen',
  deletedTest: 'Gelöschter Test',
  removeMissing: 'Beim Speichern werden Verknüpfungen zu gelöschten Tests entfernt.',
  save: 'Speichern',
  saving: 'Wird gespeichert …',
  cancel: 'Abbrechen',
  statuses: {
    'not-applicable': 'Nicht anwendbar', unlinked: 'Keine Tests zugeordnet', pending: 'Verifizierung offen',
    verified: 'Verifiziert', failed: 'Fehlgeschlagen', missing: 'Testverknüpfung fehlt',
  },
  testStatuses: { untested: 'Nicht getestet', passed: 'Bestanden', failed: 'Fehlgeschlagen', missing: 'Fehlt' },
  invalid: 'Prüfe die Testauswahl.',
  failed: 'Die Änderung konnte nicht gespeichert werden. Versuche es erneut.',
  saved: 'Testzuordnungen gespeichert.',
  testsSaved: 'Sicherheitstests gespeichert.',
  conflict: 'Dieser Eintrag wurde in einer anderen Sitzung geändert. Die aktuellen Werte werden angezeigt.',
  missing: 'Dieser Eintrag wurde entfernt. Lade das Diagramm neu.',
  'tests-changed': 'Ein ausgewählter Test wurde entfernt. Lade das Diagramm neu und aktualisiere die Zuordnungen.',
  'version-changed': 'Die Produktversion hat sich geändert. Lade das Diagramm neu, um weiterzuarbeiten.',
};

export const verificationEnglish = en;

export function useVerificationT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
