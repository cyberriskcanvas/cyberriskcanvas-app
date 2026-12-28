import { useLanguageStore, type Lang } from '@/store/languageStore';

export const commonEn = {
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  close: 'Close',
  reload: 'Reload',
  retry: 'Try again',
  unassigned: 'Unassigned',
  workingVersion: 'Working version',
  release: (number: number, label: string) => `Release v${number}${label ? ` · ${label}` : ''}`,
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageRange: (first: number, last: number, count: number) => `${first}–${last} of ${count}`,
  pdfPage: (page: number, pages: number) => `Page ${page} of ${pages}`,
  versionChanged: 'The product version changed. Reload the diagram to continue editing.',
};

export const commonDe: typeof commonEn = {
  save: 'Speichern',
  saving: 'Wird gespeichert …',
  cancel: 'Abbrechen',
  close: 'Schließen',
  reload: 'Neu laden',
  retry: 'Erneut versuchen',
  unassigned: 'Nicht zugewiesen',
  workingVersion: 'Arbeitsversion',
  release: (number, label) => `Freigabe v${number}${label ? ` · ${label}` : ''}`,
  previousPage: 'Vorherige Seite',
  nextPage: 'Nächste Seite',
  pageRange: (first, last, count) => `${first}–${last} von ${count}`,
  pdfPage: (page, pages) => `Seite ${page} von ${pages}`,
  versionChanged: 'Die Produktversion hat sich geändert. Lade das Diagramm neu, um weiterzuarbeiten.',
};

export function createI18nHook<T>(en: T, de: T): () => T {
  return function useT() {
    return useLanguageStore((state) => state.lang) === 'de' ? de : en;
  };
}

export function createI18nHookWithLang<T>(en: T, de: T): () => { language: Lang; t: T } {
  return function useTWithLang() {
    const language = useLanguageStore((state) => state.lang);
    return { language, t: language === 'de' ? de : en };
  };
}
