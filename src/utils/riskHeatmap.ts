import type { Risk } from '@/types';
import { isRating } from './riskAssessment';

export const riskHeatmapStages = ['original', 'target', 'residual'] as const;
export type RiskHeatmapStage = (typeof riskHeatmapStages)[number];

export function riskHeatmapCell(likelihood: number, impact: number) {
  return `${likelihood}:${impact}`;
}

export function riskHeatmapGroups<T extends Pick<Risk, 'likelihood' | 'impact' | 'targetRisk' | 'residualRisk'>>(
  risks: readonly T[], stage: RiskHeatmapStage,
) {
  const cells = new Map<string, T[]>();
  let rated = 0;
  for (const risk of risks) {
    const rating = stage === 'original' ? risk : stage === 'target' ? risk.targetRisk : risk.residualRisk;
    if (!rating || !isRating(rating.likelihood) || !isRating(rating.impact)) continue;
    const key = riskHeatmapCell(rating.likelihood, rating.impact);
    const members = cells.get(key);
    if (members) members.push(risk);
    else cells.set(key, [risk]);
    rated++;
  }
  return { cells, rated, missing: risks.length - rated };
}
