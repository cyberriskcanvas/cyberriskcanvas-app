import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI management summary', product: 'Product', choose: 'Select a product',
  start: 'Generate summary', snapshot: 'Metrics used', version: 'Working version',
  noVersion: 'A working version is required to generate a summary.',
  context: 'Shares the working version number and the metrics for the selected product with the configured model. Product names and free text stay in Canvas.',
  stale: 'The metrics changed. Generate a fresh summary before accepting it.',
  areas: { status: 'Current status', priorities: 'Follow-up priorities' },
  sources: { R: 'Risks and findings', M: 'Measures', G: 'Release gate and SBOM', C: 'Readiness and reporting', S: 'Support and acceptances' },
  values: { yes: 'Yes', no: 'No', unknown: 'Unknown', pass: 'Passed', fail: 'Failed' },
  metrics: {
    previouslyReleased: 'Previous release available', openCriticalRisks: 'Open critical risks',
    untriagedHighFindings: 'Untriaged high or critical findings', overdue: 'Overdue measures',
    verified: 'Verified measures', applicable: 'Applicable measures', gate: 'Gate verdict',
    hasSbom: 'SBOM available', roadmapComplete: 'Completed roadmap steps', roadmapTotal: 'Total roadmap steps',
    art14Open: 'Open Art. 14 cases', art14Overdue: 'Overdue Art. 14 cases', docsReady: 'Required documentation marked ready',
    supportDays: 'Days until support ends', acceptancesExpiringWithin30Days: 'Risk acceptances expiring within 30 days',
  },
};
const de: typeof en = {
  title: 'KI-Management-Zusammenfassung', product: 'Produkt', choose: 'Produkt auswählen',
  start: 'Zusammenfassung erstellen', snapshot: 'Verwendete Kennzahlen', version: 'Arbeitsversion',
  noVersion: 'Für eine Zusammenfassung ist eine Arbeitsversion erforderlich.',
  context: 'Übermittelt die Nummer der Arbeitsversion und die Kennzahlen des ausgewählten Produkts an das konfigurierte Modell. Produktnamen und Freitexte bleiben in Canvas.',
  stale: 'Die Kennzahlen haben sich geändert. Erstelle vor der Annahme eine neue Zusammenfassung.',
  areas: { status: 'Aktueller Stand', priorities: 'Prioritäten für die Nachverfolgung' },
  sources: { R: 'Risiken und Findings', M: 'Maßnahmen', G: 'Release-Gate und SBOM', C: 'Readiness und Meldefälle', S: 'Support und Risikoakzeptanzen' },
  values: { yes: 'Ja', no: 'Nein', unknown: 'Unbekannt', pass: 'Bestanden', fail: 'Fehlgeschlagen' },
  metrics: {
    previouslyReleased: 'Früherer Release vorhanden', openCriticalRisks: 'Offene kritische Risiken',
    untriagedHighFindings: 'Hohe oder kritische Findings ohne Triage', overdue: 'Überfällige Maßnahmen',
    verified: 'Verifizierte Maßnahmen', applicable: 'Anwendbare Maßnahmen', gate: 'Gate-Ergebnis',
    hasSbom: 'SBOM vorhanden', roadmapComplete: 'Abgeschlossene Roadmap-Schritte', roadmapTotal: 'Roadmap-Schritte insgesamt',
    art14Open: 'Offene Art.-14-Meldefälle', art14Overdue: 'Überfällige Art.-14-Meldefälle', docsReady: 'Pflichtdokumentation als bereit markiert',
    supportDays: 'Tage bis zum Supportende', acceptancesExpiringWithin30Days: 'Binnen 30 Tagen ablaufende Risikoakzeptanzen',
  },
};

export const useManagementAiT = () => useLanguageStore((state) => state.lang === 'de' ? de : en);
