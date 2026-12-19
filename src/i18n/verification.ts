import { useLanguageStore } from '@/store/languageStore';
import type { VerificationTest } from '@/utils/measureVerification';

const en = {
  title: 'Verification',
  tests: 'Security tests',
  edit: 'Edit links',
  noTests: 'This component has no security tests.',
  noRequirements: 'This product has no active security requirements available.',
  openTests: 'Open security tests',
  deleteTest: 'Delete test',
  deletedTest: 'Deleted test',
  removeMissing: 'Saving removes links to tests that have been deleted.',
  removeMissingRequirements: 'Saving removes links to requirements unavailable in this product version.',
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  statuses: {
    'not-applicable': 'Not applicable', unlinked: 'No tests linked', pending: 'Pending verification',
    verified: 'Verified', failed: 'Failed', missing: 'Test link missing', unknown: 'CI result not recorded at release',
  },
  testStatuses: {
    untested: 'Untested', passed: 'Passed', failed: 'Failed', missing: 'Missing', unknown: 'Not recorded at release',
  },
  details: {
    open: (measure: string) => `Show verification details for ${measure}`,
    heading: 'Verification and evidence',
    title: 'Linked security tests',
    close: 'Close verification details',
    test: 'Security test',
    source: 'Result source',
    requirement: 'Requirement',
    result: 'Test result',
    manual: 'Manual',
    ci: (source: string) => `CI · ${source.toUpperCase()}`,
    missing: (id: string) => `Missing test (${id})`,
    implementationPending: 'The tests passed. Verification also requires the measure to be marked as implemented.',
    evidenceFiles: 'Evidence files',
    fileCount: (count: number) => count === 1 ? '1 file' : `${count} files`,
    download: 'Download',
    downloadFile: (name: string) => `Download ${name}`,
    fileUnavailable: 'File unavailable',
  },
  invalid: 'Check the test selection.',
  failed: 'The change could not be saved. Try again.',
  saved: 'Links saved.',
  testsSaved: 'Security tests saved.',
  conflict: 'This entry changed in another session. The latest values are shown.',
  missing: 'This entry no longer exists. Reload the diagram.',
  'tests-changed': 'A selected test was removed. Reload the diagram and update the links.',
  'requirements-changed': 'A selected requirement was archived or removed. Reload the diagram and update the links.',
  'version-changed': 'The product version changed. Reload the diagram to continue editing.',
};

const de: typeof en = {
  title: 'Verifizierung',
  tests: 'Sicherheitstests',
  edit: 'Verknüpfungen bearbeiten',
  noTests: 'Für diese Komponente sind noch keine Sicherheitstests vorhanden.',
  noRequirements: 'Für dieses Produkt sind keine aktiven Sicherheitsanforderungen verfügbar.',
  openTests: 'Sicherheitstests öffnen',
  deleteTest: 'Test löschen',
  deletedTest: 'Gelöschter Test',
  removeMissing: 'Beim Speichern werden Verknüpfungen zu gelöschten Tests entfernt.',
  removeMissingRequirements: 'Beim Speichern werden Verknüpfungen zu Anforderungen entfernt, die in dieser Produktversion fehlen.',
  save: 'Speichern',
  saving: 'Wird gespeichert …',
  cancel: 'Abbrechen',
  statuses: {
    'not-applicable': 'Nicht anwendbar', unlinked: 'Keine Tests zugeordnet', pending: 'Verifizierung offen',
    verified: 'Verifiziert', failed: 'Fehlgeschlagen', missing: 'Testverknüpfung fehlt', unknown: 'CI-Ergebnis bei Freigabe nicht erfasst',
  },
  testStatuses: {
    untested: 'Nicht getestet', passed: 'Bestanden', failed: 'Fehlgeschlagen', missing: 'Fehlt', unknown: 'Bei Freigabe nicht erfasst',
  },
  details: {
    open: (measure) => `Verifizierungsdetails zu ${measure} anzeigen`,
    heading: 'Verifizierung und Nachweise',
    title: 'Verknüpfte Sicherheitstests',
    close: 'Verifizierungsdetails schließen',
    test: 'Sicherheitstest',
    source: 'Ergebnisquelle',
    requirement: 'Anforderung',
    result: 'Testergebnis',
    manual: 'Manuell',
    ci: (source) => `CI · ${source.toUpperCase()}`,
    missing: (id) => `Fehlender Test (${id})`,
    implementationPending: 'Die Tests wurden bestanden. Für die Verifizierung muss die Maßnahme auch als umgesetzt markiert sein.',
    evidenceFiles: 'Nachweisdateien',
    fileCount: (count) => count === 1 ? '1 Datei' : `${count} Dateien`,
    download: 'Herunterladen',
    downloadFile: (name) => `${name} herunterladen`,
    fileUnavailable: 'Datei nicht verfügbar',
  },
  invalid: 'Prüfe die Testauswahl.',
  failed: 'Die Änderung konnte nicht gespeichert werden. Versuche es erneut.',
  saved: 'Verknüpfungen gespeichert.',
  testsSaved: 'Sicherheitstests gespeichert.',
  conflict: 'Dieser Eintrag wurde in einer anderen Sitzung geändert. Die aktuellen Werte werden angezeigt.',
  missing: 'Dieser Eintrag wurde entfernt. Lade das Diagramm neu.',
  'tests-changed': 'Ein ausgewählter Test wurde entfernt. Lade das Diagramm neu und aktualisiere die Zuordnungen.',
  'requirements-changed': 'Eine ausgewählte Anforderung wurde archiviert oder entfernt. Lade das Diagramm neu und aktualisiere die Zuordnungen.',
  'version-changed': 'Die Produktversion hat sich geändert. Lade das Diagramm neu, um weiterzuarbeiten.',
};

export const verificationEnglish = en;

export function formatVerificationTest(test: VerificationTest, t: typeof en) {
  return {
    title: test.status === 'missing' ? t.details.missing(test.id) : test.title || test.id,
    source: test.status === 'missing' ? '–' : typeof test.ciSource === 'string' ? t.details.ci(test.ciSource) : t.details.manual,
    requirement: test.requirementId || '–',
    result: t.testStatuses[test.status],
  };
}

export function useVerificationT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
