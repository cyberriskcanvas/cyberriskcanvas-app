import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Risk heatmaps',
  coverage: (rated: number, total: number) => `${rated} of ${total} rated`,
  missing: (count: number) => `${count} unrated`,
  legend: 'Risk level',
  axes: (impact: string, likelihood: string) => `${impact} ↑ / ${likelihood} →`,
  cell: (likelihood: number, impact: number, level: string, count: number) =>
    `Likelihood ${likelihood}, impact ${impact}, ${level}, ${count} ${count === 1 ? 'risk' : 'risks'}`,
  noRisks: 'No risks in this cell.',
  acceptedByProfile: 'Accepted by protection profile',
};

const de: typeof en = {
  title: 'Risiko-Heatmaps',
  coverage: (rated, total) => `${rated} von ${total} bewertet`,
  missing: (count) => `${count} ohne Bewertung`,
  legend: 'Risikostufe',
  axes: (impact, likelihood) => `${impact} ↑ / ${likelihood} →`,
  cell: (likelihood, impact, level, count) =>
    `Eintrittswahrscheinlichkeit ${likelihood}, Auswirkung ${impact}, ${level}, ${count} ${count === 1 ? 'Risiko' : 'Risiken'}`,
  noRisks: 'In diesem Feld liegen keine Risiken.',
  acceptedByProfile: 'Durch Schutzprofil akzeptiert',
};

export function useRiskHeatmapT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
