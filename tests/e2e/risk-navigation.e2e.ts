import { expect, test } from '@playwright/test';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';
import { gatewayRiskNodes } from './risk-fixture';

test('navigate from the portfolio and edit a risk with the keyboard on a small laptop', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: gatewayRiskNodes });
  try {
    await signIn(page, fixtures.member);
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await page.getByRole('link', { name: fixtures.sharedProduct.name, exact: true }).press('Enter');
    const navigation = page.getByRole('navigation', { name: 'Product navigation' });
    await expect(navigation.getByRole('button', { name: 'Roadmap', pressed: true })).toBeVisible();
    await expect(navigation.getByRole('button', { name: 'Architecture', exact: true })).toBeVisible();
    await navigation.getByRole('button', { name: 'Risk assessment', exact: true }).press('Enter');
    await expect(navigation.getByRole('button', { name: 'Risk assessment', pressed: true })).toBeVisible();

    const table = page.getByRole('region', { name: 'Risk table', exact: true });
    const edit = table.getByRole('button', { name: 'Edit risk', exact: true });
    await edit.press('Enter');
    const editor = table.getByRole('region', { name: 'Edit risk', exact: true });
    await expect(editor).toBeFocused();
    const [tableBounds, editorBounds] = await Promise.all([table.boundingBox(), editor.boundingBox()]);
    expect(tableBounds).not.toBeNull();
    expect(editorBounds?.width ?? Infinity).toBeLessThanOrEqual(tableBounds!.width);
    await editor.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
    await expect(edit).toBeFocused();

    const search = page.getByRole('searchbox', { name: 'Search assessment', exact: true });
    await search.fill('a risk that does not exist');
    await expect(page.getByText('No entries match the current filters.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).press('Enter');
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(edit).toBeVisible();

    await page.evaluate(() => {
      localStorage.setItem('diagram-language', JSON.stringify({ state: { lang: 'de' }, version: 0 }));
    });
    await page.goto(`/diagram/${fixtures.personalProduct.diagramId}?tab=assessment`);
    const germanNavigation = page.getByRole('navigation', { name: 'Produktnavigation' });
    await expect(germanNavigation.getByRole('button', { name: 'Risikobewertung', pressed: true })).toBeVisible();
    await expect(page.getByText('In diesem Diagramm gibt es noch keine Einträge.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Architektur öffnen', exact: true }).press('Enter');
    await expect(germanNavigation.getByRole('button', { name: 'Architektur', exact: true, pressed: true })).toBeVisible();
  } finally {
    await fixtures.dispose();
  }
});
