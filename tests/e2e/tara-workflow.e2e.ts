import { expect, test } from '@playwright/test';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';
import { gatewayNode } from './risk-fixture';

const assetName = 'Calibration profile';
const threatName = 'Accidental change to calibration values';
const measureTitle = 'Require a second review of calibration changes';

test('a team member can document an asset, assess a threat and link a treatment measure', async ({ page }) => {
  test.setTimeout(90_000);
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: [gatewayNode] });
  const diagramPath = `/diagram/${fixtures.sharedProduct.diagramId}`;
  const riskRow = page.getByRole('row').filter({ has: page.getByRole('cell', { name: threatName, exact: true }) });

  try {
    await test.step('Document an asset and a threat in the component', async () => {
      await signIn(page, fixtures.member);
      await page.goto(`${diagramPath}?component=${gatewayNode.id}`);
      await page.getByRole('button', { name: 'Assets', exact: true }).click();
      await page.getByPlaceholder('Asset name (e.g. Calibration Data)', { exact: true }).fill(assetName);
      await page.getByRole('button', { name: 'Add Asset', exact: true }).click();
      await expect(page.getByText(assetName, { exact: true })).toBeVisible();

      await page.getByRole('button', { name: 'Threats & risks', exact: true }).click();
      await page.getByPlaceholder('Threat name', { exact: true }).fill(threatName);
      await page.getByRole('combobox').filter({
        has: page.getByRole('option', { name: 'T - Tampering', exact: true }),
      }).selectOption('T');
      await page.getByRole('button', { name: 'Add Threat', exact: true }).click();
      await expect(page.getByRole('button', { name: new RegExp(threatName) })).toBeVisible();
    });

    await test.step('Rate the threat and save the diagram', async () => {
      const ratings = page.getByRole('slider');
      await expect(ratings).toHaveCount(2);
      for (const rating of await ratings.all()) {
        await rating.press('End');
        await expect(rating).toHaveValue('5');
      }
      await page.getByRole('button', { name: 'Add Risk', exact: true }).click();
      await page.getByTitle('Save (Ctrl+S)', { exact: true }).click();
      await expect.poll(async () => {
        const [node] = await fixtures.readSharedDiagramNodes();
        return node?.data.risks?.[0]?.level;
      }).toBe('critical');
    });

    await test.step('Link the asset and add a measure from the risk assessment', async () => {
      await page.getByRole('button', { name: 'Risk assessment', exact: true }).click();
      await expect(riskRow.getByRole('cell', { name: 'Critical (25)', exact: true })).toBeVisible();
      await riskRow.getByRole('button', { name: 'Edit risk', exact: true }).click();
      await page.getByLabel('Likelihood', { exact: true }).selectOption('3');
      await page.locator('summary').getByText('Assets and measures', { exact: true }).click();
      await page.getByRole('checkbox', { name: assetName, exact: true }).check();
      await page.getByRole('button', { name: 'Add measure', exact: true }).click();
      await page.getByLabel('Measure title', { exact: true }).fill(measureTitle);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Assessment saved.' })).toBeVisible();
    });

    await test.step('Verify the persisted links and reopen the assessment', async () => {
      await expect.poll(async () => {
        const [node] = await fixtures.readSharedDiagramNodes();
        const asset = node?.data.assets?.find(({ name }) => name === assetName);
        const threat = node?.data.threats?.find(({ name }) => name === threatName);
        const risk = node?.data.risks?.find(({ threatId }) => threatId === threat?.id);
        const measure = node?.data.measures?.find(({ title }) => title === measureTitle);
        return {
          stride: threat?.stride,
          score: risk ? risk.likelihood * risk.impact : null,
          assetLinked: Boolean(asset && risk?.assetIds?.includes(asset.id)),
          measureLinked: Boolean(measure && risk && measure.riskId === risk.id),
          measureStatus: measure?.status,
        };
      }).toEqual({ stride: 'T', score: 15, assetLinked: true, measureLinked: true, measureStatus: 'open' });

      await page.goto(`${diagramPath}?tab=assessment`);
      await expect(riskRow.getByRole('cell', { name: 'High (15)', exact: true })).toBeVisible();
      await expect(riskRow).toContainText(assetName);
      await expect(riskRow).toContainText(measureTitle);
    });
  } finally {
    await fixtures.dispose();
  }
});
