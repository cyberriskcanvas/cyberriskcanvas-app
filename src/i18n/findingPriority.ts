import { useLanguageStore } from '@/store/languageStore';
import { elevatedEpss } from '@/utils/findingPriority';

const en = {
  title: 'Remediation priority',
  levels: { urgent: 'Urgent', high: 'High priority', review: 'Review', normal: 'Routine', closed: 'Outside the queue' },
  rules: {
    kev: 'CISA lists this unresolved finding as actively exploited (KEV).',
    highSeverity: 'The technical severity is high or critical.',
    publicHighProtection: 'An internet-facing deployment has an asset rated at least 4 of 5 for protection needs.',
    elevatedEpss: `EPSS is at least ${elevatedEpss * 100}% and the severity is at least medium or a deployment is internet-facing.`,
    missingSeverity: 'Review the finding because its technical severity is unknown.',
    routine: 'The available signals support routine remediation.',
    closed: 'The current disposition is fixed or not affected.',
    suppressed: 'The product team suppressed this finding.',
  },
  contextUnavailable: 'Architecture context is unavailable.',
  unassigned: 'This package has no documented deployment.',
  protectionNeed: (rating: number) => `Protection need ${rating}/5`,
  unknownProtection: 'Protection need unrecorded',
  verifiedMeasures: (count: number) => count === 1 ? '1 verified measure on this component' : `${count} verified measures on this component`,
  remediation: 'Remediation is documented in the finding.',
  localContext: 'Use these component records to check which measures apply to the finding.',
};

const de: typeof en = {
  title: 'Behebungspriorität',
  levels: { urgent: 'Dringend', high: 'Hohe Priorität', review: 'Prüfen', normal: 'Regulär', closed: 'Außerhalb der Bearbeitungsliste' },
  rules: {
    kev: 'CISA führt diesen offenen Befund als aktiv ausgenutzt (KEV).',
    highSeverity: 'Der technische Schweregrad ist hoch oder kritisch.',
    publicHighProtection: 'An einem über das Internet erreichbaren Einsatzort hat ein Schutzobjekt einen Schutzbedarf von mindestens 4 von 5.',
    elevatedEpss: `EPSS liegt bei mindestens ${elevatedEpss * 100} % und der Schweregrad ist mindestens mittel oder ein Einsatzort ist über das Internet erreichbar.`,
    missingSeverity: 'Der technische Schweregrad fehlt. Prüfe den Befund.',
    routine: 'Die vorliegenden Angaben sprechen für die reguläre Bearbeitung.',
    closed: 'Der Befund ist als behoben oder nicht betroffen erfasst.',
    suppressed: 'Das Produktteam hat diesen Befund ausgeblendet.',
  },
  contextUnavailable: 'Der Architekturkontext ist nicht verfügbar.',
  unassigned: 'Für dieses Paket ist kein Einsatzort dokumentiert.',
  protectionNeed: (rating) => `Schutzbedarf ${rating}/5`,
  unknownProtection: 'Schutzbedarf nicht erfasst',
  verifiedMeasures: (count) => count === 1 ? '1 verifizierte Maßnahme an dieser Komponente' : `${count} verifizierte Maßnahmen an dieser Komponente`,
  remediation: 'Im Befund ist eine Abhilfe dokumentiert.',
  localContext: 'Prüfe anhand dieser Angaben, welche Maßnahmen für den Befund greifen.',
};

export type FindingPriorityLabels = typeof en;
export function useFindingPriorityT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
