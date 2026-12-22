import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'IEC 62443 · Security levels by FR',
  scope: 'Record the target and the achieved level from a technical assessment. Add an evidence reference and rationale for each achieved level.',
  subject: 'Zone or conduit', zone: (name: string) => `Zone · ${name}`, conduit: (name: string) => `Conduit · ${name}`,
  category: 'Foundational Requirement', target: 'Target (SL-T)', achieved: 'Assessed (SL-A)', gap: 'Gap', action: 'Actions',
  assessment: (name: string) => `Assessment · ${name}`, edit: (name: string) => `Edit ${name}`,
  unset: 'Not recorded', review: 'Review required', who: (name: string) => `Recorded by ${name}`,
  rationale: 'Rationale', evidenceUrl: 'Evidence URL', evidence: 'Open evidence', evidenceHelp: 'Use an HTTP(S) link to the assessment report or test record.',
  empty: 'Model a populated zone or a connection across zones to record a security level.',
  loading: 'Loading security levels…', retry: 'Reload', loadFailed: 'The security levels could not be loaded.',
  save: 'Save assessment', cancel: 'Cancel', saving: 'Saving…', saved: 'Security level assessment saved.',
  invalid: 'Check the target. An achieved level requires a rationale and a valid evidence URL.',
  unavailable: 'This version or scope is no longer available for editing.',
  changed: 'The architecture or test results changed. Review the current scope before saving again.',
  conflict: 'This assessment changed in another session. The current record is now shown.',
  failed: 'The security level assessment could not be saved.',
};

const de: typeof en = {
  title: 'IEC 62443 · Security Levels je FR',
  scope: 'Erfasse Sollstufe und erreichte Stufe aus einer fachlichen Bewertung. Hinterlege für jede erreichte Stufe eine Begründung und eine Nachweisreferenz.',
  subject: 'Zone oder Conduit', zone: (name) => `Zone · ${name}`, conduit: (name) => `Conduit · ${name}`,
  category: 'Foundational Requirement', target: 'Soll (SL-T)', achieved: 'Bewertet (SL-A)', gap: 'Differenz', action: 'Aktionen',
  assessment: (name) => `Bewertung · ${name}`, edit: (name) => `${name} bearbeiten`,
  unset: 'Nicht erfasst', review: 'Prüfung nötig', who: (name) => `Erfasst von ${name}`,
  rationale: 'Begründung', evidenceUrl: 'Nachweis-URL', evidence: 'Nachweis öffnen', evidenceHelp: 'Verlinke den Prüfbericht oder Testnachweis per HTTP(S).',
  empty: 'Modelliere eine Zone mit Komponenten oder eine Verbindung über eine Zonengrenze, um Security Levels zu erfassen.',
  loading: 'Security Levels werden geladen …', retry: 'Neu laden', loadFailed: 'Die Security Levels konnten nicht geladen werden.',
  save: 'Bewertung speichern', cancel: 'Abbrechen', saving: 'Wird gespeichert …', saved: 'Security-Level-Bewertung gespeichert.',
  invalid: 'Überprüfe die Sollstufe. Eine erreichte Stufe braucht eine Begründung und eine gültige Nachweis-URL.',
  unavailable: 'Diese Version oder dieser Bereich kann nicht mehr bearbeitet werden.',
  changed: 'Die Architektur oder Testergebnisse haben sich geändert. Prüfe den aktuellen Stand vor der nächsten Bewertung.',
  conflict: 'Die Bewertung wurde in einer anderen Sitzung geändert. Der aktuelle Stand wird angezeigt.',
  failed: 'Die Security-Level-Bewertung konnte nicht gespeichert werden.',
};

export function useIecSecurityLevelsT() {
  const language = useLanguageStore((state) => state.lang);
  return { language, t: language === 'de' ? de : en };
}
