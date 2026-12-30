import { expect, test } from '@playwright/test';
import pg from 'pg';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';

test('a product can be renamed by its team and not by a review team', async ({ browser, page }) => {
  const fixtures = await seedProductFixtures({ secondAccountTeam: 'review' });
  const { id, diagramId, name } = fixtures.sharedProduct;
  const newName = `${name} renamed`;
  const db = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
  await db.connect();
  try {
    // As createProject does: the first diagram carries the product name.
    await db.query('UPDATE diagrams SET name = $1 WHERE id = $2', [name, diagramId]);
    await signIn(page, fixtures.member);
    const rename = page.getByRole('button', { name: `Rename ${name}`, exact: true });
    const dialog = page.getByRole('dialog', { name: 'Rename project' });
    const field = dialog.getByLabel('Project name', { exact: true });

    await rename.click();
    await expect(field).toHaveValue(name);
    await field.fill('   ');
    await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await rename.click();
    await field.fill(`  ${newName} `);
    await field.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('link', { name: newName, exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name: newName, exact: true })).toBeVisible();

    const { rows } = await db.query(
      'SELECT p.name, d.name AS diagram FROM projects p JOIN diagrams d ON d."projectId" = p.id WHERE p.id = $1', [id]);
    expect(rows).toEqual([{ name: newName, diagram: newName }]);

    const reviewContext = await browser.newContext();
    try {
      const reviewPage = await reviewContext.newPage();
      await signIn(reviewPage, fixtures.otherAccount);
      await expect(reviewPage.getByRole('link', { name: newName, exact: true })).toBeVisible();
      await expect(reviewPage.getByRole('button', { name: `Rename ${newName}`, exact: true })).toHaveCount(0);
    } finally {
      await reviewContext.close();
    }
  } finally {
    await db.end();
    await fixtures.dispose();
  }
});
