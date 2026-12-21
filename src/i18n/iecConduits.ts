import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'IEC 62443 · Conduits', editor: 'IEC 62443 · Conduit assessment', conduit: 'Conduit', target: 'Conduit target', noTarget: 'No target recorded',
  scope: 'Each link crossing a zone boundary has its own assessment using the built-in IEC 62443-3-3 catalogue.',
  empty: 'No connections cross a zone boundary in this diagram.', outside: 'Outside defined zones', openConnection: 'Open connection',
  edit: 'Edit assessment', save: 'Save assessment', saving: 'Saving assessment…', cancel: 'Cancel', saved: 'Conduit assessment saved.',
  needsReview: 'The connection has changed. Check its evidence and exclusions before saving the assessment again.',
  test: 'Evidence or applicability', unassigned: 'Open', exclude: 'Not applicable', reason: 'Reason for exclusion', missingTest: 'Linked test unavailable',
  statuses: { open: 'Open', outdated: 'Review required', excluded: 'Not applicable', verified: 'Passing test linked', 'needs-evidence': 'Passing test missing' },
  invalid: 'Check the target and enter a reason for each exclusion.', unavailable: 'The conduit is no longer editable in this version.',
  'test-missing': 'One of the selected tests is no longer available on an endpoint.',
  'connection-changed': 'The saved connection differs from the displayed one. Save or reload the diagram, then reopen its assessment.',
  conflict: 'The assessment changed in another session. Review the current values before editing again.', failed: 'The assessment could not be saved.',
};

const de: typeof en = {
  title: 'IEC 62443 · Conduits', editor: 'IEC 62443 · Conduit-Bewertung', conduit: 'Conduit', target: 'Sollstufe des Conduits', noTarget: 'Keine Sollstufe erfasst',
  scope: 'Jede Verbindung über eine Zonengrenze erhält eine eigene Bewertung anhand des hinterlegten IEC-62443-3-3-Katalogs.',
  empty: 'Dieses Diagramm enthält keine Verbindungen über Zonengrenzen.', outside: 'Außerhalb definierter Zonen', openConnection: 'Verbindung öffnen',
  edit: 'Bewertung bearbeiten', save: 'Bewertung speichern', saving: 'Bewertung wird gespeichert …', cancel: 'Abbrechen', saved: 'Conduit-Bewertung gespeichert.',
  needsReview: 'Die Verbindung hat sich geändert. Prüfe Nachweise und Ausschlüsse, bevor du die Bewertung erneut speicherst.',
  test: 'Nachweis oder Anwendbarkeit', unassigned: 'Offen', exclude: 'Nicht anwendbar', reason: 'Begründung für den Ausschluss', missingTest: 'Verknüpfter Test nicht verfügbar',
  statuses: { open: 'Offen', outdated: 'Prüfung nötig', excluded: 'Nicht anwendbar', verified: 'Bestandener Test verknüpft', 'needs-evidence': 'Bestandener Test fehlt' },
  invalid: 'Überprüfe die Sollstufe und begründe jeden Ausschluss.', unavailable: 'Der Conduit kann in dieser Version nicht mehr bearbeitet werden.',
  'test-missing': 'Einer der gewählten Tests ist an den Endpunkten nicht mehr verfügbar.',
  'connection-changed': 'Der gespeicherte Verbindungsstand weicht ab. Speichere oder lade das Diagramm neu und öffne die Bewertung erneut.',
  conflict: 'Die Bewertung wurde in einer anderen Sitzung geändert. Prüfe den aktuellen Stand vor der nächsten Bearbeitung.', failed: 'Die Bewertung konnte nicht gespeichert werden.',
};

export function useIecConduitsT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
