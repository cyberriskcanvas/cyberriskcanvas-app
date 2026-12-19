import { useLanguageStore } from '@/store/languageStore';

const en = {
  unassigned: 'Unassigned',
  loading: 'Loading project members…',
  failed: 'Project members could not be loaded. Reopen this form to retry.',
};

const de: typeof en = {
  unassigned: 'Nicht zugewiesen',
  loading: 'Projektmitglieder werden geladen …',
  failed: 'Projektmitglieder konnten nicht geladen werden. Öffne das Formular erneut.',
};

export function useProjectAssigneesT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
