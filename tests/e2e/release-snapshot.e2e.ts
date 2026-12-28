import { expect, test, type Page } from '@playwright/test';
import { signIn } from './login';
import { downloadPdfText } from './pdf-download';
import { seedProductFixtures } from './product-fixtures';
import { gatewayRiskNodes } from './risk-fixture';

async function saveLikelihood(page: Page, likelihood: string, score: string) {
  await page.getByRole('button', { name: 'Edit risk', exact: true }).click();
  await page.getByLabel('Likelihood', { exact: true }).selectOption(likelihood);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Assessment saved.' })).toBeVisible();
  await expect(page.getByRole('cell', { name: score, exact: true })).toBeVisible();
}

test('freezing a version preserves its risk assessment after the working version changes', async ({ page }) => {
  test.setTimeout(90_000);
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: gatewayRiskNodes });
  const releaseLabel = 'Reviewed baseline';
  try {
    await test.step('Edit the working assessment and freeze version 1', async () => {
      await signIn(page, fixtures.member);
      await page.goto(`/diagram/${fixtures.sharedProduct.diagramId}`);
      await page.getByRole('button', { name: 'Risk assessment', exact: true }).click();
      await saveLikelihood(page, '5', 'Critical (20)');

      await page.getByTitle('Freeze version', { exact: true }).click();
      const label = page.getByPlaceholder('e.g. 1.0 or CRA-Audit-2026-Q2');
      await label.fill(releaseLabel);
      await page.locator('form').filter({ has: label }).getByRole('button', { name: 'Freeze version', exact: true }).click();
      await expect(label).toBeHidden();

      const versions = await fixtures.readSharedProductVersions();
      expect(versions).toMatchObject([
        { id: fixtures.sharedProduct.versionId, number: 1, status: 'frozen', label: releaseLabel, frozenByName: fixtures.member.name },
        { number: 2, status: 'active', nodes: null },
      ]);
      expect(versions[0].nodes?.[0]?.data.risks?.[0]?.likelihood).toBe(5);
    });

    await test.step('Edit version 2 and verify the saved snapshot stays unchanged', async () => {
      await saveLikelihood(page, '2', 'Medium (8)');
      await expect.poll(async () => {
        const [gateway] = await fixtures.readSharedDiagramNodes();
        return gateway?.data.risks?.[0]?.likelihood;
      }).toBe(2);

      const [frozen] = await fixtures.readSharedProductVersions();
      expect(frozen.nodes?.[0]?.data.risks?.[0]?.likelihood).toBe(5);
    });

    await test.step('Compare the archived and working ratings in Reports & exports', async () => {
      await page.getByRole('link', { name: 'Reports & exports', exact: true }).click();
      await page.getByRole('button', { name: 'Version comparison', exact: true }).click();
      await page.getByLabel('Base version').selectOption({ label: `v1 · ${releaseLabel} · Frozen` });
      await page.getByLabel('Target version').selectOption({ label: 'v2 · Working version' });
      await page.getByRole('button', { name: 'Compare versions', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Version 1 → Version 2', exact: true })).toBeVisible();

      const change = page.locator('details').filter({
        has: page.locator('summary').getByText('Incorrect access decision', { exact: true }),
      });
      await change.locator('summary').click();
      const rating = change.getByText('Initial rating', { exact: true }).locator('..');
      await expect(rating.locator('dd')).toHaveText(/5 × 4 = 20\s*→\s*2 × 4 = 8/);
    });

    await test.step('Download the version comparison and check both ratings in the PDF', async () => {
      const report = await downloadPdfText(page, 'Download comparison PDF', /-version-comparison-v1-v2-\d{4}-\d{2}-\d{2}\.pdf$/);
      expect(report).toContain('Version comparison');
      expect(report).toContain(`v1 · ${releaseLabel} · Frozen`);
      expect(report).toContain('v2 · Working version');
      expect(report).toContain('Incorrect access decision');
      expect(report).toMatch(/Initial rating\s+5\s*×\s*4\s*=\s*20\s+2\s*×\s*4\s*=\s*8/);
    });
  } finally {
    await fixtures.dispose();
  }
});
