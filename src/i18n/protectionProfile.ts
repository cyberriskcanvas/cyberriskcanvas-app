// UI copy for operating environment / protection zone presets, assumptions and risk acceptance (de/en).
import { useLanguageStore } from '@/store/languageStore';
import type { AssumptionId, ProtectionPresetId } from '@/lib/protectionProfile';

const en = {
  title: 'Protection zone & operating assumptions',
  intro: 'Define once where the product operates. Risks inherit realistic BSI baseline probabilities, redundant internal checks (such as internal fieldbus encryption) stay quiet, and the assumptions flow into CRA Annex II.',
  presetLabel: 'Operating environment preset',
  likelihoodBadge: (l: number) => `BSI baseline likelihood ${l}/5`,
  presets: {
    protected_ot: {
      title: 'Protected facility / control cabinet',
      desc: 'Isolated OT / embedded controller in a locked cabinet or access-controlled room. Skilled personnel only.',
    },
    closed_corporate: {
      title: 'Closed corporate / plant network',
      desc: 'On-premises in a segmented network behind an operator firewall without direct internet access.',
    },
    shared_network: {
      title: 'Shared customer / home network',
      desc: 'Consumer IoT or devices in untrusted LAN/Wi-Fi operated by non-technical users.',
    },
    internet_exposed: {
      title: 'Internet-exposed / cloud / mobile',
      desc: 'Directly reachable from public networks or untrusted devices. Full protection controls required.',
    },
    custom: {
      title: 'Custom environment',
      desc: 'Configure BSI Annex D parameters and security assumptions manually.',
    },
  } satisfies Record<ProtectionPresetId, { title: string; desc: string }>,
  bsiParamsTitle: 'BSI TR-03183-1 Annex D defaults',
  bsiInterface: 'Interface exposure',
  bsiAccess: 'Access restriction',
  bsiUser: 'User capability',
  assumptionsTitle: 'Operating assumptions',
  assumptionsHint: 'Checked assumptions are documented as operator obligations in CRA Annex II and quiet matching internal model-check alerts.',
  assumptions: {
    physical_access_restricted: {
      title: 'Restricted physical access (e.g. locked cabinet)',
      desc: 'Only authorized, skilled staff have physical access to the hardware.',
    },
    isolated_network: {
      title: 'Dedicated / isolated network (no direct internet)',
      desc: 'The product runs in a segmented OT or dedicated network without direct public internet exposure.',
    },
    internal_unencrypted: {
      title: 'Internal communication inside zone may be unencrypted',
      desc: 'Suppresses M02 alerts for internal fieldbus/zone links (PROFINET, Modbus, CAN, …). Zone-crossing links (M01) still trigger!',
    },
    operator_perimeter_firewall: {
      title: 'Operator firewall / DMZ at network perimeter',
      desc: 'External network transitions are protected by the operator.',
    },
    no_personal_data: {
      title: 'No personal data processed',
      desc: 'The product does not store or process personally identifiable information.',
    },
  } satisfies Record<AssumptionId, { title: string; desc: string }>,
  customAssumptionsLabel: 'Additional operating assumptions (one per line)',
  customAssumptionsPlaceholder: 'e.g. Cabinet door is monitored by tamper switch',
  acceptanceTitle: 'Automatic acceptance of low risks in this protection zone',
  acceptanceEnable: 'Accept low risks automatically (BSI §5.14.3)',
  acceptanceHint: 'When rating a threat whose score (Likelihood × Impact) is at or below the threshold, it is automatically accepted with the rationale below. Reversible per risk at any time.',
  acceptanceMaxScore: 'Maximum score (BSI allows up to 4 = Low)',
  acceptanceRationale: 'Standard acceptance rationale',
  unset: 'Not configured yet (uses neutral defaults)',
  configure: 'Configure protection zone',
  clear: 'Reset protection zone',
  zoneSection: {
    title: 'Zone protection profile',
    inherit: 'Inherit from product',
    override: 'Custom protection zone for this boundary',
    inheritedFrom: (presetTitle: string, l: number) => `Inherited: ${presetTitle} (L=${l})`,
    noneOnProduct: 'No product protection zone set yet.',
  },
  riskHint: {
    inheritedProduct: (presetTitle: string, l: number) => `Pre-filled from product protection zone: ${presetTitle} (L=${l})`,
    inheritedZone: (zone: string, presetTitle: string, l: number) => `Pre-filled from zone "${zone}": ${presetTitle} (L=${l})`,
    autoAcceptedBadge: 'Accepted via protection zone',
    staleAutoAcceptBadge: 'Protection zone changed — review acceptance',
    acceptedStatus: 'accepted',
    autoAcceptedNotice: (score: number, max: number) => `Score ${score} ≤ ${max}: will be accepted automatically via the protection zone.`,
    revokeAcceptance: 'Revoke & add measure instead',
  },
  team: {
    label: 'Team',
    personal: 'Personal',
    personalHint: 'Personal (only visible to me)',
  },
  wizard: {
    stepTitle: 'Protection Zone',
    skipEmpty: 'Skip – start with an empty canvas',
  },
  saveError: 'Could not save changes. Please try again.',
  modelCheckCovered: {
    heading: (n: number) => `Covered by protection zone (${n})`,
    internalUnencrypted: (zone: string) => `Covered by protection zone${zone ? ` "${zone}"` : ''}: internal unencrypted communication is accepted by operating assumption.`,
    maintenanceRestricted: (zone: string) => `Covered by protection zone${zone ? ` "${zone}"` : ''}: isolated network with restricted physical access.`,
  },
  craSuggestion: {
    label: 'Suggestion from protection zone',
    apply: 'Apply suggestion',
  },
  docsFill: {
    button: 'Fill from protection zone',
    hint: 'Generates operator obligations from the configured protection zone and assumptions.',
  },
};

const de: typeof en = {
  title: 'Schutzbereich & Betriebsannahmen',
  intro: 'Einmal festlegen, in welcher Umgebung das Produkt betrieben wird. Risiken erben realistische BSI-Grundwahrscheinlichkeiten, unnötige interne Abfragen (z. B. Verschlüsselung im Schaltschrank) entfallen und die Annahmen fließen automatisch in CRA Anhang II ein.',
  presetLabel: 'Schutzbereich-Vorlage',
  likelihoodBadge: (l: number) => `BSI-Basis-Wahrscheinlichkeit ${l}/5`,
  presets: {
    protected_ot: {
      title: 'Geschützter Bereich / Schaltschrank (OT)',
      desc: 'Isolierte Steuerung / Embedded-Gerät im abgeschlossenen Schaltschrank oder Betriebsraum. Zugang nur für Fachpersonal.',
    },
    closed_corporate: {
      title: 'Geschlossenes Firmen-/Werksnetz',
      desc: 'On-Premises im segmentierten Netz hinter Betreiber-Firewall ohne direkten Internetzugang.',
    },
    shared_network: {
      title: 'Geteiltes Kunden-/Heimnetz (IoT)',
      desc: 'Endkunden-Geräte im geteilten LAN/WLAN mit ungeschulten Nutzern.',
    },
    internet_exposed: {
      title: 'Internet-exponiert / Cloud / Mobil',
      desc: 'Direkt aus öffentlichen Netzen erreichbar. Volle Schutzmaßnahmen erforderlich.',
    },
    custom: {
      title: 'Benutzerdefiniert',
      desc: 'BSI-Annex-D-Parameter und Sicherheitsannahmen frei zusammenstellen.',
    },
  },
  bsiParamsTitle: 'BSI TR-03183-1 Anhang-D-Standardwerte',
  bsiInterface: 'Schnittstellen-Exposition',
  bsiAccess: 'Zugangsbeschränkung',
  bsiUser: 'Nutzerkompetenz',
  assumptionsTitle: 'Betriebsannahmen (Sicherheitsannahmen)',
  assumptionsHint: 'Aktivierte Annahmen werden automatisch als Betreiberpflichten in CRA Anhang II übernommen und vermeiden redundante interne Architektur-Warnungen.',
  assumptions: {
    physical_access_restricted: {
      title: 'Beschränkter physischer Zugang (z. B. Schaltschrank)',
      desc: 'Nur autorisiertes Fachpersonal hat physischen Zugang zur Hardware.',
    },
    isolated_network: {
      title: 'Dediziertes / isoliertes Netz (kein direktes Internet)',
      desc: 'Betrieb in einem segmentierten OT- oder Spezialnetz ohne direkte Internetanbindung.',
    },
    internal_unencrypted: {
      title: 'Interne Kommunikation innerhalb der Zone unverschlüsselt akzeptiert',
      desc: 'Deckt M02-Hinweise für interne Feldbus-/Zonen-Verbindungen (PROFINET, Modbus, CAN, …) ab. Zonengrenzen (M01) bleiben scharf!',
    },
    operator_perimeter_firewall: {
      title: 'Betreiber-Firewall / DMZ am Netzübergang',
      desc: 'Übergänge nach außen werden betreiberseitig geschützt.',
    },
    no_personal_data: {
      title: 'Keine personenbezogenen Daten',
      desc: 'Das Produkt verarbeitet bestimmungsgemäß keine personenbezogenen Daten.',
    },
  },
  customAssumptionsLabel: 'Weitere eigene Betriebsannahmen (eine pro Zeile)',
  customAssumptionsPlaceholder: 'z. B. Schaltschranktür wird über Sabotagekontakt überwacht',
  acceptanceTitle: 'Automatische Akzeptanz geringer Risiken im Schutzbereich',
  acceptanceEnable: 'Geringe Risiken automatisch akzeptieren (BSI §5.14.3)',
  acceptanceHint: 'Wird eine Bedrohung mit Risiko-Score (Wahrscheinlichkeit × Auswirkung) bis zum Schwellenwert bewertet, gilt das Risiko automatisch mit der Standardbegründung als akzeptiert. Pro Risiko jederzeit aufhebbar.',
  acceptanceMaxScore: 'Maximaler Risiko-Score (BSI erlaubt bis 4 = Niedrig)',
  acceptanceRationale: 'Standardbegründung für Risikoakzeptanz',
  unset: 'Noch nicht festgelegt (neutrale Standardwerte)',
  configure: 'Schutzbereich festlegen',
  clear: 'Schutzbereich zurücksetzen',
  zoneSection: {
    title: 'Zonen-Schutzbereich',
    inherit: 'Vom Produkt erben',
    override: 'Eigener Schutzbereich für diese Zone',
    inheritedFrom: (presetTitle: string, l: number) => `Geerbt: ${presetTitle} (L=${l})`,
    noneOnProduct: 'Noch kein Produkt-Schutzbereich festgelegt.',
  },
  riskHint: {
    inheritedProduct: (presetTitle: string, l: number) => `Vorbelegt durch Produkt-Schutzbereich: ${presetTitle} (L=${l})`,
    inheritedZone: (zone: string, presetTitle: string, l: number) => `Vorbelegt durch Zone „${zone}“: ${presetTitle} (L=${l})`,
    autoAcceptedBadge: 'Per Schutzbereich akzeptiert',
    staleAutoAcceptBadge: 'Schutzbereich geändert — Akzeptanz prüfen',
    acceptedStatus: 'akzeptiert',
    autoAcceptedNotice: (score: number, max: number) => `Score ${score} ≤ ${max}: wird per Schutzbereich automatisch akzeptiert.`,
    revokeAcceptance: 'Aufheben & Maßnahme anlegen',
  },
  team: {
    label: 'Team',
    personal: 'Persönlich',
    personalHint: 'Persönlich (nur für mich sichtbar)',
  },
  wizard: {
    stepTitle: 'Schutzbereich',
    skipEmpty: 'Überspringen – mit leerem Canvas starten',
  },
  saveError: 'Änderungen konnten nicht gespeichert werden. Bitte erneut versuchen.',
  modelCheckCovered: {
    heading: (n: number) => `Durch Schutzbereich abgedeckt (${n})`,
    internalUnencrypted: (zone: string) => `Durch Schutzbereich${zone ? ` „${zone}“` : ''} abgedeckt: interne unverschlüsselte Kommunikation ist gemäß Betriebsannahme akzeptiert.`,
    maintenanceRestricted: (zone: string) => `Durch Schutzbereich${zone ? ` „${zone}“` : ''} abgedeckt: isoliertes Netz mit beschränktem physischem Zugang.`,
  },
  craSuggestion: {
    label: 'Vorschlag aus Schutzbereich',
    apply: 'Vorschlag übernehmen',
  },
  docsFill: {
    button: 'Aus Schutzbereich füllen',
    hint: 'Erzeugt die Betriebsbedingungen aus dem festgelegten Schutzbereich und den Annahmen.',
  },
};

export type ProtectionProfileT = typeof en;

export function getProtectionProfileT(lang: 'de' | 'en'): ProtectionProfileT {
  return lang === 'de' ? de : en;
}

export function useProtectionProfileT() {
  const lang = useLanguageStore((s) => s.lang);
  return { t: lang === 'de' ? de : en, lang };
}
