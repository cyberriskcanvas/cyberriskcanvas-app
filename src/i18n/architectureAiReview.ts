import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'AI architecture review',
  context: 'Shares saved component and interface descriptions, zone assignments and configured assumption types with the model.',
  limits: 'Review these suggestions against the canvas before recording your decision.',
  start: 'Check architecture', tooLarge: 'This diagram has too much data for one AI review.',
  emptyDiagram: 'Add a hardware or software component and save the diagram before starting the review.',
  stale: 'The architecture data changed. Run a fresh check before accepting suggestions.',
  diagram: 'Diagram', profile: 'Operating profile', interface: 'Interface', zone: 'Zone', component: 'Component',
  show: 'Show on canvas', unspecified: 'Unspecified',
  encryption: 'Encryption', encrypted: 'Enabled', unencrypted: 'Disabled', assumptions: 'Assumptions',
  areas: { components: 'Components', interfaces: 'Interfaces', assumptions: 'Operating assumptions' },
};
const de: typeof en = {
  title: 'KI-Architekturprüfung',
  context: 'Übermittelt gespeicherte Beschreibungen von Komponenten und Schnittstellen, Zonenzuordnungen und Arten der hinterlegten Schutzannahmen.',
  limits: 'Gleiche die Hinweise vor deiner Entscheidung mit dem Canvas ab.',
  start: 'Architektur prüfen', tooLarge: 'Dieses Diagramm hat zu viele Daten für eine einzelne KI-Prüfung.',
  emptyDiagram: 'Füge eine Hardware- oder Softwarekomponente hinzu und speichere das Diagramm vor der Prüfung.',
  stale: 'Die Architekturdaten wurden geändert. Starte vor dem Annehmen eine neue Prüfung.',
  diagram: 'Diagramm', profile: 'Betriebsprofil', interface: 'Schnittstelle', zone: 'Zone', component: 'Komponente',
  show: 'Im Canvas anzeigen', unspecified: 'Nicht angegeben',
  encryption: 'Verschlüsselung', encrypted: 'Aktiviert', unencrypted: 'Deaktiviert', assumptions: 'Schutzannahmen',
  areas: { components: 'Komponenten', interfaces: 'Schnittstellen', assumptions: 'Schutzannahmen' },
};

export const useArchitectureAiReviewT = () => useLanguageStore((state) => state.lang === 'de' ? de : en);
