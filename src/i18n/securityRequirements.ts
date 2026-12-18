import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Requirements',
  new: 'Add requirement',
  edit: 'Edit requirement',
  name: 'Title',
  rationale: 'Rationale',
  criteria: 'Acceptance criteria',
  references: 'References',
  referenceExample: 'e.g. CRA ER.5, IEC 62443 CR 1.1',
  archive: 'Archive requirement',
  archived: 'Archived',
  active: 'Active',
  save: 'Save requirement',
  saving: 'Saving…',
  cancel: 'Cancel',
  empty: 'This product has no security requirements yet.',
  noMatches: 'No requirements match your search.',
  diagramMeasures: 'Measures in this diagram',
  noLinks: 'No measures linked in this diagram.',
  missing: 'Unknown requirement',
  invalid: 'Enter a title and acceptance criteria within the displayed limits.',
  saved: 'Requirement saved.',
  conflict: 'This requirement changed in another session. The latest values are shown.',
  'version-changed': 'The product version changed. Reload the diagram to continue editing.',
  failed: 'The requirement could not be saved. Try again.',
};

const de: typeof en = {
  title: 'Anforderungen',
  new: 'Anforderung hinzufügen',
  edit: 'Anforderung bearbeiten',
  name: 'Titel',
  rationale: 'Begründung',
  criteria: 'Akzeptanzkriterien',
  references: 'Referenzen',
  referenceExample: 'z. B. CRA ER.5, IEC 62443 CR 1.1',
  archive: 'Anforderung archivieren',
  archived: 'Archiviert',
  active: 'Aktiv',
  save: 'Anforderung speichern',
  saving: 'Wird gespeichert …',
  cancel: 'Abbrechen',
  empty: 'Für dieses Produkt sind noch keine Sicherheitsanforderungen erfasst.',
  noMatches: 'Keine Anforderungen entsprechen der Suche.',
  diagramMeasures: 'Maßnahmen in diesem Diagramm',
  noLinks: 'In diesem Diagramm sind keine Maßnahmen zugeordnet.',
  missing: 'Unbekannte Anforderung',
  invalid: 'Gib einen Titel und Akzeptanzkriterien innerhalb der angezeigten Grenzen ein.',
  saved: 'Anforderung gespeichert.',
  conflict: 'Diese Anforderung wurde in einer anderen Sitzung geändert. Die aktuellen Werte werden angezeigt.',
  'version-changed': 'Die Produktversion hat sich geändert. Lade das Diagramm neu, um weiterzuarbeiten.',
  failed: 'Die Anforderung konnte nicht gespeichert werden. Versuche es erneut.',
};

export function useSecurityRequirementsT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
