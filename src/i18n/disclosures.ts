import { useLanguageStore } from '@/store/languageStore';
import { commonDe, commonEn } from './common';

const en = {
  cra: 'CRA reporting', psirt: 'PSIRT cases', loading: 'Loading cases…',
  newCase: 'Record a report', receivedAt: 'Received', title: 'Title', summary: 'Report summary',
  reporter: 'Reporter or reference', affectedVersions: 'Affected versions', ownerId: 'Owner',
  dueAt: 'Next follow-up', unassigned: commonEn.unassigned, formerOwner: 'Former project member',
  save: commonEn.save, cancel: commonEn.cancel, none: 'No reports recorded yet.', select: 'Select a case',
  open: 'Open', closed: 'Closed', overdue: 'Follow-up overdue', timeline: 'Case history',
  edit: 'Case details', record: 'Record activity', activity: 'Activity', note: 'Details and references',
  lessons: 'Lessons learned', download: 'Download closing report',
  invalid: 'Check the required fields, dates and owner.',
  stale: 'This case changed. Reload it before saving again.',
  failed: 'The request failed. Try again.',
  reload: 'Reload cases', saved: 'Saved.',
  events: {
    intake: 'Report received', escalation: 'Escalation', reportable: 'CRA reporting required',
    notReportable: 'CRA reporting not required', reporterUpdate: 'Reporter update',
    customerUpdate: 'Customer communication', advisory: 'Advisory publication',
    close: 'Closing report', reopen: 'Reopened',
  },
};
const de: typeof en = {
  cra: 'CRA-Meldungen', psirt: 'PSIRT-Fälle', loading: 'Fälle werden geladen …',
  newCase: 'Meldung erfassen', receivedAt: 'Eingang', title: 'Titel', summary: 'Zusammenfassung der Meldung',
  reporter: 'Meldende Person oder Referenz', affectedVersions: 'Betroffene Versionen', ownerId: 'Verantwortlich',
  dueAt: 'Nächste Wiedervorlage', unassigned: commonDe.unassigned, formerOwner: 'Ehemaliges Projektmitglied',
  save: commonDe.save, cancel: commonDe.cancel, none: 'Bisher sind keine Meldungen erfasst.', select: 'Fall auswählen',
  open: 'Offen', closed: 'Abgeschlossen', overdue: 'Wiedervorlage überfällig', timeline: 'Fallverlauf',
  edit: 'Falldetails', record: 'Aktivität erfassen', activity: 'Aktivität', note: 'Details und Referenzen',
  lessons: 'Erkenntnisse', download: 'Abschlussbericht herunterladen',
  invalid: 'Bitte Pflichtfelder, Datum und Zuständigkeit prüfen.',
  stale: 'Dieser Fall wurde geändert. Lade ihn vor dem Speichern neu.',
  failed: 'Die Anfrage ist fehlgeschlagen. Versuche es erneut.',
  reload: 'Fälle neu laden', saved: 'Gespeichert.',
  events: {
    intake: 'Meldung eingegangen', escalation: 'Eskalation', reportable: 'CRA-Meldung erforderlich',
    notReportable: 'Keine CRA-Meldung erforderlich', reporterUpdate: 'Rückmeldung an meldende Person',
    customerUpdate: 'Kundenkommunikation', advisory: 'Veröffentlichung eines Advisory',
    close: 'Abschlussbericht', reopen: 'Wieder geöffnet',
  },
};

export function useDisclosuresT() {
  const lang = useLanguageStore((s) => s.lang);
  return { t: lang === 'de' ? de : en, lang };
}
