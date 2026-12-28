import { expect, test } from '@playwright/test';
import type { DiagramNode } from '@/types';
import { signIn } from './login';
import { downloadPdfText } from './pdf-download';
import { seedProductFixtures } from './product-fixtures';
import { gatewayNode } from './risk-fixture';

const rationale = 'Calibration changes require a second review.';
const nodes: DiagramNode[] = [{
  ...gatewayNode,
  data: {
    ...gatewayNode.data,
    assets: [{ id: 'asset', name: 'Calibration data', category: 'data' }],
    threats: [{ id: 'threat', name: 'Configuration drift', stride: 'T' }],
    risks: [{
      id: 'risk', threatId: 'threat', likelihood: 4, impact: 4, level: 'high', status: 'open', assetIds: ['asset'],
      residualRisk: { likelihood: 1, impact: 3, rationale, assessedBy: 'Release Reviewer', assessedAt: '2026-07-14T10:00:00Z' },
    }],
    measures: [{ id: 'measure', riskId: 'risk', title: 'Review changes', status: 'open' }],
  },
}];

test('the risk report PDF contains the rating, treatment and residual assessment', async ({ page }) => {
  test.setTimeout(90_000);
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: nodes });
  try {
    await signIn(page, fixtures.member);
    await page.goto(`/diagram/${fixtures.sharedProduct.diagramId}/dashboard?tab=risks`);

    const report = await downloadPdfText(page, 'Export PDF', /^CRA-.+-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(report).toContain('Risk Assessment Report');
    expect(report).toMatch(/Customer Gateway Configuration drift 4 4 16 HIGH open/);
    expect(report).toMatch(/Assets and measures Component Linked Threat Assets Measures Customer Gateway Configuration drift Calibration data Review changes/);
    expect(report).toContain('Residual Risk');
    expect(report).toContain('LOW (L1 × I3)');
    expect(report).toContain(rationale);
  } finally {
    await fixtures.dispose();
  }
});
