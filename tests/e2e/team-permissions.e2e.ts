import { expect, test } from '@playwright/test';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';
import { gatewayRiskNodes } from './risk-fixture';

test('review teams can read another team’s assessment and product teams can edit it', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: gatewayRiskNodes, secondAccountTeam: 'review' });
  const assessmentUrl = `/diagram/${fixtures.sharedProduct.diagramId}?tab=assessment`;
  try {
    await test.step('Review a product from another team without edit or release actions', async () => {
      await signIn(page, fixtures.otherAccount);
      await page.getByRole('button', { name: 'Table', exact: true }).click();
      await page.getByRole('link', { name: fixtures.sharedProduct.name, exact: true }).click();
      await page.getByRole('button', { name: 'Risk assessment', exact: true }).click();
      await expect(page.getByRole('cell', { name: 'High (16)', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Edit risk', exact: true })).toBeHidden();
      await expect(page.getByTitle('Freeze version', { exact: true })).toBeHidden();
      await page.getByText('Import and export', { exact: true }).click();
      await expect(page.getByRole('button', { name: 'Export table as CSV', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Import risks from Excel', exact: true })).toBeHidden();

      const project = fixtures.sharedProduct;
      const response = await page.request.post(`/api/projects/${project.id}/versions/${project.versionId}/freeze`, {
        data: { label: 'Review attempt', frozenByName: fixtures.otherAccount.name },
      });
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({ error: 'Project not found' });
      expect(await fixtures.readSharedProductVersions()).toMatchObject([
        { id: project.versionId, number: 1, status: 'active' },
      ]);
    });

    await test.step('Save a change as the product team and show it to the reviewer', async () => {
      const editorContext = await browser.newContext({ baseURL });
      try {
        const editor = await editorContext.newPage();
        await signIn(editor, fixtures.member);
        await editor.goto(assessmentUrl);
        await expect(editor.getByTitle('Freeze version', { exact: true })).toBeVisible();
        await editor.getByRole('button', { name: 'Edit risk', exact: true }).click();
        await editor.getByLabel('Likelihood', { exact: true }).selectOption('5');
        await editor.getByRole('button', { name: 'Save', exact: true }).click();
        await expect(editor.getByRole('status').filter({ hasText: 'Assessment saved.' })).toBeVisible();
        await expect(editor.getByRole('cell', { name: 'Critical (20)', exact: true })).toBeVisible();
        await expect.poll(async () => {
          const [gateway] = await fixtures.readSharedDiagramNodes();
          return gateway?.data.risks?.[0]?.likelihood;
        }).toBe(5);

        await page.goto(assessmentUrl);
        await expect(page.getByRole('cell', { name: 'Critical (20)', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Edit risk', exact: true })).toBeHidden();
      } finally {
        await editorContext.close();
      }
    });
  } finally {
    await fixtures.dispose();
  }
});
