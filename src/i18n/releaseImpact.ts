import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Release impact review', release: 'Release to review',
  baseline: (number: number) => `Compared with v${number}`,
  open: (count: number) => `${count} open`,
  done: 'Reviewed', showDone: 'Show reviewed items',
  first: 'This is the first release.',
  missing: 'The previous release has no stored architecture snapshot.',
  legacy: 'This release has no recorded impact review.',
  none: 'No follow-up items were identified.',
  allDone: 'All items have been reviewed.',
  noRelease: 'Release a version to see its follow-up items.',
  failed: 'The impact review could not be loaded or saved.',
  retry: 'Try again', loading: 'Loading impact review…',
  edit: 'Record review', note: 'Review comment', save: 'Mark reviewed', cancel: 'Cancel',
  already: 'This item was already reviewed. The saved comment is shown below.',
  product: 'Product operating profile',
  kinds: { assumption: 'Protection assumption', risk: 'Risk decision', test: 'Security test', evidence: 'Evidence' },
  reasons: { changed: 'Changed in this release', context: 'Affected by related changes' },
};
const de: typeof en = {
  title: 'Änderungsprüfung zum Release', release: 'Zu prüfendes Release',
  baseline: (number) => `Verglichen mit v${number}`,
  open: (count) => `${count} offen`,
  done: 'Geprüft', showDone: 'Geprüfte Punkte anzeigen',
  first: 'Das ist das erste Release.',
  missing: 'Zum vorherigen Release ist kein Architekturstand gespeichert.',
  legacy: 'Für dieses Release ist keine Änderungsprüfung gespeichert.',
  none: 'Es wurden keine Prüfpunkte ermittelt.',
  allDone: 'Alle Punkte sind geprüft.',
  noRelease: 'Nach einer Release-Freigabe erscheinen hier die Prüfpunkte.',
  failed: 'Die Änderungsprüfung konnte nicht geladen oder gespeichert werden.',
  retry: 'Erneut versuchen', loading: 'Änderungsprüfung wird geladen …',
  edit: 'Prüfung dokumentieren', note: 'Prüfkommentar', save: 'Als geprüft markieren', cancel: 'Abbrechen',
  already: 'Dieser Punkt wurde bereits geprüft. Der gespeicherte Kommentar steht unten.',
  product: 'Betriebsprofil des Produkts',
  kinds: { assumption: 'Schutzannahme', risk: 'Risikoentscheidung', test: 'Sicherheitstest', evidence: 'Nachweis' },
  reasons: { changed: 'In diesem Release geändert', context: 'Von verbundenen Änderungen betroffen' },
};
export function useReleaseImpactT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
