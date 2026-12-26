import { commonDe, commonEn, createI18nHook } from './common';

const en = {
  unassigned: commonEn.unassigned,
  loading: 'Loading project members…',
  failed: 'Project members could not be loaded. Reopen this form to retry.',
};

const de: typeof en = {
  unassigned: commonDe.unassigned,
  loading: 'Projektmitglieder werden geladen …',
  failed: 'Projektmitglieder konnten nicht geladen werden. Öffne das Formular erneut.',
};

export const useProjectAssigneesT = createI18nHook(en, de);
