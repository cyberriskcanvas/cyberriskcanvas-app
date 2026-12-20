import type { NodeData, Risk } from '@/types';

export type RiskTreatmentLink = { id: string; label?: string };
export type RiskTreatmentLinks = { assets: RiskTreatmentLink[]; measures: RiskTreatmentLink[] };

export function riskTreatmentIndex({ assets, measures }: Pick<NodeData, 'assets' | 'measures'>) {
  const assetLabels = new Map((assets ?? []).filter(({ draft }) => !draft).map(({ id, name }) => [id, name || id]));
  const measuresByRisk = new Map<string, RiskTreatmentLink[]>();
  for (const { id, title, riskId } of measures ?? []) {
    if (!riskId) continue;
    const links = measuresByRisk.get(riskId) ?? [];
    links.push({ id, label: title || id });
    measuresByRisk.set(riskId, links);
  }
  return { assetLabels, measuresByRisk };
}

export function riskTreatmentLinks(
  risk: Pick<Risk, 'id' | 'assetIds'>, { assetLabels, measuresByRisk }: ReturnType<typeof riskTreatmentIndex>,
): RiskTreatmentLinks {
  return {
    assets: [...new Set(risk.assetIds)].map((id) => ({ id, label: assetLabels.get(id) })),
    measures: measuresByRisk.get(risk.id) ?? [],
  };
}

export function riskTreatmentLinkLabel({ id, label }: RiskTreatmentLink, missingAsset: string) {
  return label ?? `${missingAsset} (${id})`;
}
