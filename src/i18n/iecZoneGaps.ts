import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'IEC 62443 gaps by zone', zone: 'Zone', unzoned: 'Outside defined zones', target: 'Component targets', noTarget: 'No target recorded',
  scope: 'Uses the requirements in the built-in catalogue and the linked component tests in this diagram.',
  empty: 'Add components to assess requirement coverage by zone.', none: 'No applicable requirements.',
  missingTargets: (count: number) => count === 1 ? '1 component lacks a target level' : `${count} components lack target levels`,
  open: (count: number) => `${count} open`, needsEvidence: (count: number) => `${count} without passing evidence`,
  verified: (count: number, total: number) => `${count} of ${total} backed by passing tests`,
  statuses: { open: 'Control gap', 'needs-evidence': 'Passing evidence missing', verified: 'Backed by passing tests' },
  noTest: 'No test linked',
  categories: {
    IAC: 'Identification and authentication', UC: 'Use control', SI: 'System integrity', DC: 'Data confidentiality',
    RDF: 'Restricted data flow', TRE: 'Timely response to events', RA: 'Resource availability',
  },
};

const de: typeof en = {
  title: 'IEC 62443 · Lücken nach Zonen', zone: 'Zone', unzoned: 'Außerhalb definierter Zonen', target: 'Sollstufen der Komponenten', noTarget: 'Keine Sollstufe erfasst',
  scope: 'Die Auswertung verwendet den hinterlegten Anforderungskatalog und die verknüpften Komponententests dieses Diagramms.',
  empty: 'Füge Komponenten hinzu, um die Anforderungen je Zone auszuwerten.', none: 'Keine anwendbaren Anforderungen.',
  missingTargets: (count) => count === 1 ? '1 Komponente ohne Sollstufe' : `${count} Komponenten ohne Sollstufe`,
  open: (count) => `${count} offen`, needsEvidence: (count) => `${count} ohne bestandenen Nachweis`,
  verified: (count, total) => `${count} von ${total} durch bestandene Tests belegt`,
  statuses: { open: 'Anforderung offen', 'needs-evidence': 'Bestandener Nachweis fehlt', verified: 'Durch bestandene Tests belegt' },
  noTest: 'Kein Test zugeordnet',
  categories: {
    IAC: 'Identifikation und Authentifizierung', UC: 'Nutzungskontrolle', SI: 'Systemintegrität', DC: 'Datenvertraulichkeit',
    RDF: 'Eingeschränkter Datenfluss', TRE: 'Rechtzeitige Reaktion auf Ereignisse', RA: 'Ressourcenverfügbarkeit',
  },
};

export function useIecZoneGapsT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
