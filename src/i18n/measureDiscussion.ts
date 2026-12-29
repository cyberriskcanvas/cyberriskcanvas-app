import { commonDe, commonEn, createI18nHookWithLang } from './common';

const en = {
  title: 'Discussion', close: 'Close discussion', loading: 'Loading discussion…',
  empty: 'No comments yet.', readOnly: 'This discussion is read-only.', unavailable: 'This discussion is unavailable in the selected version.',
  loadFailed: 'The discussion could not be loaded.', retry: commonEn.retry, more: 'Load older comments',
  comment: 'Comment', mention: 'Mention a team member', removeMention: (name: string) => `Remove mention of ${name}`,
  post: 'Post comment', posting: 'Posting…', posted: 'Comment posted.',
  invalid: 'Check the comment text and try again.',
  'invalid-mentions': 'One of the selected people is no longer available. Remove the mention or reopen the discussion to refresh the team list.',
  'version-changed': 'This version has been released. Reopen the discussion from the current worklist to keep commenting.',
  missing: 'The measure is no longer available in this version.', postFailed: 'The comment could not be posted. Try again.',
  inbox: 'Measure mentions', inboxEmpty: 'No unread mentions.', newCount: (count: string) => `${count} new`,
  dismiss: 'Mark as read', inboxFailed: 'The mentions could not be loaded.', dismissFailed: 'The mention could not be marked as read.',
};

const de: typeof en = {
  title: 'Diskussion', close: 'Diskussion schließen', loading: 'Diskussion wird geladen…',
  empty: 'Noch keine Kommentare.', readOnly: 'Diese Diskussion ist schreibgeschützt.', unavailable: 'Diese Diskussion ist in der gewählten Version nicht verfügbar.',
  loadFailed: 'Die Diskussion konnte nicht geladen werden.', retry: commonDe.retry, more: 'Ältere Kommentare laden',
  comment: 'Kommentar', mention: 'Teammitglied erwähnen', removeMention: (name) => `Erwähnung von ${name} entfernen`,
  post: 'Kommentar senden', posting: 'Wird gesendet…', posted: 'Kommentar gesendet.',
  invalid: 'Überprüfe den Kommentartext und versuche es erneut.',
  'invalid-mentions': 'Eine der ausgewählten Personen ist nicht mehr verfügbar. Entferne die Erwähnung oder öffne die Diskussion erneut, um die Teamauswahl zu aktualisieren.',
  'version-changed': 'Diese Version wurde freigegeben. Öffne die Diskussion aus der aktuellen Maßnahmenliste, um weiterzuschreiben.',
  missing: 'Die Maßnahme ist in dieser Version nicht mehr verfügbar.', postFailed: 'Der Kommentar konnte nicht gesendet werden. Versuche es erneut.',
  inbox: 'Erwähnungen in Maßnahmen', inboxEmpty: 'Keine ungelesenen Erwähnungen.', newCount: (count) => `${count} neu`,
  dismiss: 'Als gelesen markieren', inboxFailed: 'Die Erwähnungen konnten nicht geladen werden.', dismissFailed: 'Die Erwähnung konnte nicht als gelesen markiert werden.',
};

export const useMeasureDiscussionT = createI18nHookWithLang(en, de);
