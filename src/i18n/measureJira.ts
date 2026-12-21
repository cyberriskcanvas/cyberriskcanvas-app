import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Jira', close: 'Close Jira details', issueKey: 'Issue key', link: 'Link issue', sync: 'Refresh Jira status', unlink: 'Remove link',
  syncedAt: 'Last checked', status: 'Jira status', saved: 'Jira link updated.', removed: 'Jira link removed.', saving: 'Updating Jira link…',
  guidance: 'Enter the key of an existing issue in the configured Jira project.',
  invalid: 'Check the Jira entry and try again.', 'invalid-key': 'Enter an issue key from the configured Jira project.',
  'not-configured': 'Jira is not configured for this product.', 'not-found': 'Jira did not return an issue from the configured project.',
  'jira-access': 'The configured Jira account cannot read this issue.', 'rate-limited': 'Jira is limiting requests. Try again later.',
  'jira-unavailable': 'Jira is currently unavailable. Try again later.', unavailable: 'The measure is no longer editable in this version.',
  conflict: 'The Jira link changed in another session. The latest link is shown.', failed: 'The Jira link could not be updated.',
};

const de: typeof en = {
  title: 'Jira', close: 'Jira-Details schließen', issueKey: 'Vorgangsschlüssel', link: 'Vorgang verknüpfen', sync: 'Jira-Status abrufen', unlink: 'Verknüpfung lösen',
  syncedAt: 'Zuletzt abgerufen', status: 'Jira-Status', saved: 'Jira-Verknüpfung aktualisiert.', removed: 'Jira-Verknüpfung gelöst.', saving: 'Jira-Verknüpfung wird aktualisiert …',
  guidance: 'Gib den Schlüssel eines bestehenden Vorgangs im konfigurierten Jira-Projekt ein.',
  invalid: 'Überprüfe die Jira-Eingabe und versuche es erneut.', 'invalid-key': 'Gib einen Vorgangsschlüssel aus dem konfigurierten Jira-Projekt ein.',
  'not-configured': 'Jira ist für dieses Produkt nicht konfiguriert.', 'not-found': 'Jira hat keinen Vorgang aus dem konfigurierten Projekt geliefert.',
  'jira-access': 'Das konfigurierte Jira-Konto darf diesen Vorgang nicht lesen.', 'rate-limited': 'Jira begrenzt die Anfragen. Versuche es später erneut.',
  'jira-unavailable': 'Jira ist gerade nicht erreichbar. Versuche es später erneut.', unavailable: 'Die Maßnahme kann in dieser Version nicht mehr bearbeitet werden.',
  conflict: 'Die Jira-Verknüpfung wurde in einer anderen Sitzung geändert. Der aktuelle Stand wird angezeigt.', failed: 'Die Jira-Verknüpfung konnte nicht aktualisiert werden.',
};

export function useMeasureJiraT() {
  const language = useLanguageStore((state) => state.lang);
  return { language, t: language === 'de' ? de : en };
}
