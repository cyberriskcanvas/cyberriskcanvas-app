import { useLanguageStore } from '@/store/languageStore';
import type { ProjectTransferErrorCode } from '@/utils/projectTransfer';

const en = {
  export: (name: string) => `Export ${name}`,
  exportShort: 'Export',
  import: 'Import project',
  importShort: 'Import',
  exporting: 'Exporting project…',
  importing: 'Importing project…',
  imported: (name: string) => `“${name}” was imported.`,
  open: 'Open project',
  close: 'Close',
  scope: 'The file contains the working version with diagrams, risks, measures, SBOM and uploaded files. Released versions, reviews, CI results and reporting cases are not included.',
  missing: (names: string[]) => `These files were missing in the source installation and are not included: ${names.join(', ')}`,
  errors: {
    'too-large': 'The project exceeds the limit of 200 MB.',
    'not-an-archive': 'This file is not a ZIP archive. Select a file created with “Export” on a product card.',
    'unknown-format': 'This file is not a project export from CyberRisk Canvas.',
    'newer-format': 'This export comes from a newer version of CyberRisk Canvas. Update this installation first.',
    damaged: 'The file is damaged. Export the project again. Nothing was imported.',
    invalid: 'The file contains invalid data. Nothing was imported.',
    failed: 'The transfer failed. Try again or check the server log.',
  } satisfies Record<ProjectTransferErrorCode, string>,
};

const de: typeof en = {
  export: (name) => `${name} exportieren`,
  exportShort: 'Exportieren',
  import: 'Projekt importieren',
  importShort: 'Import',
  exporting: 'Projekt wird exportiert …',
  importing: 'Projekt wird importiert …',
  imported: (name) => `„${name}“ wurde importiert.`,
  open: 'Projekt öffnen',
  close: 'Schließen',
  scope: 'Die Datei enthält den aktuellen Arbeitsstand mit Diagrammen, Risiken, Maßnahmen, SBOM und hochgeladenen Dateien. Freigegebene Versionen, Prüfungen, CI-Ergebnisse und Meldefälle sind nicht enthalten.',
  missing: (names) => `Diese Dateien fehlten in der Quellinstallation und sind nicht enthalten: ${names.join(', ')}`,
  errors: {
    'too-large': 'Das Projekt überschreitet die Grenze von 200 MB.',
    'not-an-archive': 'Diese Datei ist kein ZIP-Archiv. Wähle eine Datei aus, die über „Exportieren“ auf einer Produktkarte erstellt wurde.',
    'unknown-format': 'Diese Datei ist kein Projektexport aus CyberRisk Canvas.',
    'newer-format': 'Dieser Export stammt aus einer neueren Version von CyberRisk Canvas. Aktualisiere zuerst diese Installation.',
    damaged: 'Die Datei ist beschädigt. Exportiere das Projekt erneut. Es wurde nichts importiert.',
    invalid: 'Die Datei enthält ungültige Daten. Es wurde nichts importiert.',
    failed: 'Die Übertragung ist fehlgeschlagen. Versuche es erneut oder prüfe das Server-Protokoll.',
  },
};

export function useProjectTransferT() {
  const lang = useLanguageStore((s) => s.lang);
  return { en, de }[lang];
}
