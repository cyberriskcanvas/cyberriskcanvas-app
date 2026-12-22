import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Component library', close: 'Close component library', search: 'Search components', component: 'Component', version: 'Library version',
  loading: 'Loading library…', empty: 'Publish a canvas component to start the library.', noMatches: 'No matching components.',
  insert: 'Insert component', inserting: 'Loading component…', loadFailed: 'The component library could not be loaded.',
  unavailable: 'This component or its selected version is unavailable.', retry: 'Reload',
  publishSection: 'Publish selected component', chooseSource: 'Select a hardware or software component in the canvas to publish it.',
  destination: 'Publish to', newEntry: 'New library entry', name: 'Library name', publish: 'Publish version', publishing: 'Publishing…',
  saved: (version: number) => `Library version ${version} saved.`, conflict: 'A new version was published in another session. The latest version is shown.',
  invalid: 'Check the library name and the selected component.', missing: 'The selected component is no longer available.',
  'version-changed': 'The product version changed. Reload the canvas and try again.', failed: 'The revision could not be published.',
  portable: 'Library copies carry assets, template threats, planned measures and test definitions.',
  pinned: (name: string, version: number) => `${name} · Library v${version}`,
};

const de: typeof en = {
  title: 'Komponentenbibliothek', close: 'Komponentenbibliothek schließen', search: 'Komponenten suchen', component: 'Komponente', version: 'Bibliotheksversion',
  loading: 'Bibliothek wird geladen …', empty: 'Veröffentliche eine Canvas-Komponente, um die Bibliothek anzulegen.', noMatches: 'Keine passenden Komponenten.',
  insert: 'Komponente einfügen', inserting: 'Komponente wird geladen …', loadFailed: 'Die Komponentenbibliothek konnte nicht geladen werden.',
  unavailable: 'Diese Komponente oder die gewählte Version ist nicht verfügbar.', retry: 'Neu laden',
  publishSection: 'Ausgewählte Komponente veröffentlichen', chooseSource: 'Wähle im Canvas eine Hardware- oder Softwarekomponente zum Veröffentlichen aus.',
  destination: 'Veröffentlichen in', newEntry: 'Neuer Bibliothekseintrag', name: 'Bibliotheksname', publish: 'Version veröffentlichen', publishing: 'Wird veröffentlicht …',
  saved: (version) => `Bibliotheksversion ${version} gespeichert.`, conflict: 'In einer anderen Sitzung wurde eine neue Version veröffentlicht. Die aktuelle Version wird angezeigt.',
  invalid: 'Überprüfe den Bibliotheksnamen und die ausgewählte Komponente.', missing: 'Die ausgewählte Komponente ist nicht mehr verfügbar.',
  'version-changed': 'Die Produktversion hat sich geändert. Lade den Canvas neu und versuche es erneut.', failed: 'Die Version konnte nicht veröffentlicht werden.',
  portable: 'Bibliothekskopien übernehmen Schutzobjekte, Vorlagenbedrohungen, geplante Maßnahmen und Testdefinitionen.',
  pinned: (name, version) => `${name} · Bibliothek v${version}`,
};

export function useComponentLibraryT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
