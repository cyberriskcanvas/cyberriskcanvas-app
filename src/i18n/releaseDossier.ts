import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'CRA release dossier',
  version: 'Product release',
  release: (number: number, label: string) => `Release v${number}${label ? ` · ${label}` : ''}`,
  intro: 'Export the recorded release as a PDF, JSON and the original evidence files.',
  download: 'Download dossier ZIP',
  loading: 'Loading releases…',
  noReleases: 'Freeze a product version to create a release dossier.',
  preparing: 'Preparing dossier…',
  filesProgress: (done: number, total: number) => `Reading originals (${done}/${total})…`,
  failed: 'The dossier could not be loaded. Try again.',
  retry: 'Try again',
  tooLarge: (limit: number) => `The original evidence exceeds ${limit} MiB. Download its files separately.`,
  tooMany: 'There are too many original files for one ZIP.',
  unavailableFiles: (count: number) => `The dossier lists ${count} unavailable original file(s).`,
  documentationMissing: 'Product documentation was not recorded for this release.',
  architectureMissing: 'No architecture snapshots were recorded for this release.',
  scope: 'The coverage table describes the documentation available in this package. The conformity assessment is separate.',
  product: 'Product', purpose: 'Intended purpose', support: 'Support period', contact: 'Vulnerability reporting contact',
  standards: 'Applied standards', releaseDate: 'Release date (UTC)', releasedBy: 'Released by',
  annex: 'Annex VII documentation coverage', point: 'Point', status: 'Status', available: 'Included', partial: 'Partial', missing: 'Missing',
  detail: 'Included material', original: 'Original file', note: 'Recorded note', draft: 'Draft',
  annexPoints: {
    '1a': 'Intended purpose', '1b': 'Software versions', '1c': 'Hardware illustrations', '1d': 'User information',
    '2a': 'System architecture', '2b': 'Vulnerability handling', '2c': 'Production and monitoring', '3': 'Risk assessment',
    '4': 'Support period and rationale', '5': 'Applied standards', '6': 'Conformity test reports', '7': 'EU declaration of conformity', '8': 'SBOM',
  } as Record<string, string>,
  architecture: 'Architecture', diagrams: 'Diagrams', components: 'Components', risks: 'Risk assessment',
  component: 'Component', risk: 'Risk', initial: 'Initial score', residual: 'Residual score',
  requirements: 'Security requirements', tests: 'Security tests', sbom: 'Versioned SBOM inventory',
  verification: 'Verification', decision: 'Risk acceptance', ci: 'CI release decision', evidence: 'Original evidence',
  testStatuses: { passed: 'Passed', failed: 'Failed', untested: 'Untested', unknown: 'Unavailable' },
};

const de: typeof en = {
  title: 'CRA-Freigabedossier',
  version: 'Produktfreigabe',
  release: (number, label) => `Freigabe v${number}${label ? ` · ${label}` : ''}`,
  intro: 'Die dokumentierte Freigabe als PDF, JSON und Originalnachweise exportieren.',
  download: 'Dossier-ZIP herunterladen',
  loading: 'Freigaben werden geladen …',
  noReleases: 'Gib eine Produktversion frei, um ein Dossier zu erstellen.',
  preparing: 'Dossier wird erstellt …',
  filesProgress: (done, total) => `Originale werden geladen (${done}/${total}) …`,
  failed: 'Das Dossier konnte nicht geladen werden. Versuche es erneut.',
  retry: 'Erneut versuchen',
  tooLarge: (limit) => `Die Originalnachweise überschreiten ${limit} MiB. Lade die Dateien einzeln herunter.`,
  tooMany: 'Es gibt zu viele Originaldateien für ein ZIP.',
  unavailableFiles: (count) => `Das Dossier führt ${count} nicht verfügbare Originaldatei(en) auf.`,
  documentationMissing: 'Für diese Freigabe wurden keine Produktdokumentdaten erfasst.',
  architectureMissing: 'Für diese Freigabe wurden keine Architekturstände erfasst.',
  scope: 'Die Übersicht zeigt die in diesem Paket dokumentierten Inhalte. Die Konformitätsbewertung erfolgt separat.',
  product: 'Produkt', purpose: 'Bestimmungsgemäßer Zweck', support: 'Supportzeitraum', contact: 'Kontakt für Schwachstellenmeldungen',
  standards: 'Angewandte Normen', releaseDate: 'Freigabedatum (UTC)', releasedBy: 'Freigegeben von',
  annex: 'Dokumentationsstand zu Anhang VII', point: 'Punkt', status: 'Status', available: 'Enthalten', partial: 'Teilweise', missing: 'Fehlt',
  detail: 'Enthaltene Unterlagen', original: 'Originaldatei', note: 'Erfasste Notiz', draft: 'Entwurf',
  annexPoints: {
    '1a': 'Bestimmungsgemäßer Zweck', '1b': 'Softwareversionen', '1c': 'Abbildungen der Hardware', '1d': 'Nutzerinformationen',
    '2a': 'Systemarchitektur', '2b': 'Umgang mit Schwachstellen', '2c': 'Produktion und Überwachung', '3': 'Risikobewertung',
    '4': 'Supportzeitraum und Begründung', '5': 'Angewandte Normen', '6': 'Konformitätsprüfberichte', '7': 'EU-Konformitätserklärung', '8': 'SBOM',
  },
  architecture: 'Architektur', diagrams: 'Diagramme', components: 'Komponenten', risks: 'Risikobewertung',
  component: 'Komponente', risk: 'Risiko', initial: 'Ausgangswert', residual: 'Restrisikowert',
  requirements: 'Sicherheitsanforderungen', tests: 'Sicherheitstests', sbom: 'Versionsbezogene SBOM-Bestandsliste',
  verification: 'Verifizierung', decision: 'Risikoakzeptanz', ci: 'CI-Freigabeentscheidung', evidence: 'Originalnachweise',
  testStatuses: { passed: 'Bestanden', failed: 'Fehlgeschlagen', untested: 'Ungeprüft', unknown: 'Nicht verfügbar' },
};

export type ReleaseDossierLabels = typeof en;
export function useReleaseDossierT() {
  const lang = useLanguageStore((state) => state.lang);
  return { lang, t: lang === 'de' ? de : en };
}
