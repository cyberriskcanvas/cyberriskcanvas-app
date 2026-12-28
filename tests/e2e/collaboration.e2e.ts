import { expect, test, type Page } from '@playwright/test';
import { gatewayRiskNodes } from './risk-fixture';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';

const scoreCell = (page: Page, name: string) => page.getByRole('cell', { name, exact: true });
const assessmentButton = (page: Page) => page.getByRole('button', { name: 'Risk assessment', exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });

test('team members see live risk updates and cannot overwrite a newer assessment', async ({ context, browser, baseURL }) => {
  test.setTimeout(90_000);
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: gatewayRiskNodes, secondAccountTeam: 'product' });
  try {
    const peerContext = await browser.newContext({ baseURL });
    try {
      const [first, second] = await Promise.all([context.newPage(), peerContext.newPage()]);
      const path = `/diagram/${fixtures.sharedProduct.diagramId}`;
      await test.step('Open the same diagram in two independent sessions', async () => {
        await Promise.all([
          signIn(first, fixtures.member),
          signIn(second, fixtures.otherAccount),
        ]);
        await Promise.all([first.goto(path), second.goto(path)]);
        await Promise.all([assessmentButton(first).click(), assessmentButton(second).click()]);
        await Promise.all([
          expect(first.getByTitle(fixtures.otherAccount.name, { exact: true })).toBeVisible(),
          expect(second.getByTitle(fixtures.member.name, { exact: true })).toBeVisible(),
        ]);
        for (const page of [first, second]) {
          await expect(scoreCell(page, 'High (16)')).toBeVisible();
          await page.getByRole('button', { name: 'Edit risk', exact: true }).click();
        }
      });

      await test.step('Receive the saved score live and reject the stale edit', async () => {
        await first.getByLabel('Likelihood', { exact: true }).selectOption('5');
        await second.getByLabel('Likelihood', { exact: true }).selectOption('2');
        await save(first).click();
        await expect(first.getByRole('status').filter({ hasText: 'Assessment saved.' })).toBeVisible();
        await expect(scoreCell(second, 'Critical (20)')).toBeVisible();
        await expect(second.getByLabel('Likelihood', { exact: true })).toHaveValue('2');

        await save(second).click();
        await expect(second.getByRole('alert').filter({ hasText: 'This risk changed in another session.' })).toBeVisible();
        await expect(scoreCell(second, 'Critical (20)')).toBeVisible();
      });

      await test.step('Verify the buffered edit was persisted and survives reload', async () => {
        await expect.poll(async () => {
          const [gateway] = await fixtures.readSharedDiagramNodes();
          return gateway?.data.risks?.[0]?.likelihood;
        }).toBe(5);
        await second.goto(path);
        await assessmentButton(second).click();
        await expect(scoreCell(second, 'Critical (20)')).toBeVisible();
      });
    } finally {
      await peerContext.close();
    }
  } finally {
    await fixtures.dispose();
  }
});
