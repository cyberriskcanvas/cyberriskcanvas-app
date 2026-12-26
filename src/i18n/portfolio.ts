import { useLanguageStore } from '@/store/languageStore';

const en = {
  orgTitle: 'Organisation',
  orgOpen: 'Open organisation',
  orgHint: 'What the CRA requires of you as the manufacturer, once for all products.',
  frozen: (n: number) => `${n} frozen`,
  cards: 'Cards', table: 'Table',
  portfolio: 'Portfolio', team: 'Team', allTeams: 'All teams', withoutTeam: 'Without a team',
  products: 'Products', critical: 'Open critical risks', overdue: 'Overdue measures',
  verified: 'Verified measures', docs: 'CRA documents ready', sbom: 'Products with an SBOM',
  expiring: 'Acceptances expiring in 30 days', productIndicators: 'Product security',
  loading: 'Loading portfolio…', unavailable: 'Portfolio figures could not be loaded.', retry: 'Retry',
  history: 'Daily portfolio history', day: 'Date (UTC)', coverage: 'Products recorded',
  historyEmpty: 'Daily figures will appear here after the first capture.',
  historyBasis: 'The last 30 days use the current product selection. Totals appear on days with figures for all selected working products.',
  basis: 'Figures cover working versions in this selection. CRA documents are ready when Annex II and the declaration of conformity have no open points.',
  roadmap: (done: number, total: number) => `Roadmap ${done}/${total}`,
  allDone: 'Roadmap complete',
  gate: { pass: 'Gate passed', fail: 'Gate failed', unknown: 'No gate result yet' },
  high: (n: number) => `${n} high+ open`,
  art14: (open: number, overdue: number) => (overdue > 0 ? `Art. 14: ${overdue} overdue` : `Art. 14: ${open} open`),
  support: (days: number) => (days >= 0 ? `Support ${days} days` : `Support ended ${-days} days ago`),
  assessment: { none: '', open: 'Assessment open', approved: 'Approved', rejected: 'Rejected' } as Record<string, string>,
  cols: { product: 'Product', cls: 'Class', version: 'Version / release', roadmap: 'Roadmap', gate: 'Release gate', high: 'High+ findings', art14: 'Art. 14', support: 'Support', assessment: 'Assessment' },
  none: '-',
};

const de: typeof en = {
  orgTitle: 'Organisation',
  orgOpen: 'Organisation öffnen',
  orgHint: 'Was der CRA von Ihnen als Hersteller verlangt, einmal für alle Produkte.',
  frozen: (n) => `${n} eingefroren`,
  cards: 'Karten', table: 'Tabelle',
  portfolio: 'Portfolio', team: 'Team', allTeams: 'Alle Teams', withoutTeam: 'Ohne Team',
  products: 'Produkte', critical: 'Offene kritische Risiken', overdue: 'Überfällige Maßnahmen',
  verified: 'Verifizierte Maßnahmen', docs: 'Vollständige CRA-Dokumente', sbom: 'Produkte mit SBOM',
  expiring: 'In 30 Tagen auslaufende Akzeptanzen', productIndicators: 'Produktsicherheit',
  loading: 'Portfolio wird geladen …', unavailable: 'Die Portfolio-Kennzahlen konnten nicht geladen werden.', retry: 'Erneut versuchen',
  history: 'Tagesverlauf des Portfolios', day: 'Datum (UTC)', coverage: 'Erfasste Produkte',
  historyEmpty: 'Nach der ersten Erfassung erscheinen hier die Tageswerte.',
  historyBasis: 'Die letzten 30 Tage beziehen sich auf die aktuelle Produktauswahl. Summen erscheinen für Tage, an denen Werte für alle ausgewählten Produkte mit Arbeitsversion vorliegen.',
  basis: 'Die Kennzahlen beziehen sich auf die Arbeitsversionen der Auswahl. Die CRA-Dokumente gelten als vollständig, wenn Anhang II und die Konformitätserklärung keine offenen Punkte enthalten.',
  roadmap: (done, total) => `Fahrplan ${done}/${total}`,
  allDone: 'Fahrplan abgeschlossen',
  gate: { pass: 'Gate bestanden', fail: 'Gate nicht bestanden', unknown: 'Noch kein Gate-Ergebnis' },
  high: (n) => `${n} High+ offen`,
  art14: (open, overdue) => (overdue > 0 ? `Art. 14: ${overdue} überfällig` : `Art. 14: ${open} offen`),
  support: (days) => (days >= 0 ? `Support ${days} Tage` : `Support seit ${-days} Tagen beendet`),
  assessment: { none: '', open: 'Assessment offen', approved: 'Freigegeben', rejected: 'Abgelehnt' },
  cols: { product: 'Produkt', cls: 'Klasse', version: 'Version / Release', roadmap: 'Fahrplan', gate: 'Release-Gate', high: 'High+-Funde', art14: 'Art. 14', support: 'Support', assessment: 'Assessment' },
  none: '-',
};

export function usePortfolioT() {
  const lang = useLanguageStore((s) => s.lang);
  return { t: { en, de }[lang], lang };
}
