import { expect, test } from '@playwright/test';
import pg from 'pg';
import type { DiagramNode } from '@/types';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';
import { gatewayRiskNodes } from './risk-fixture';

test('a product survives export and import as a new product', async ({ page }) => {
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: gatewayRiskNodes });
  const { name, id } = fixtures.sharedProduct;
  const db = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
  await db.connect();
  try {
    await signIn(page, fixtures.member);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: `Export ${name}`, exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.crc-project\.zip$/);

    // The shared product belongs to the member too, so the copy gets a free name.
    await page.locator('input[type="file"]').setInputFiles(await download.path());
    await expect(page.getByText(`“${name} (2)” was imported.`)).toBeVisible();
    await expect(page.getByRole('link', { name: `${name} (2)`, exact: true })).toBeVisible();

    const { rows } = await db.query<{ projectId: string; nodes: DiagramNode[]; ownerId: string; teamId: string | null }>(
      `SELECT p.id AS "projectId", p."ownerId", p."teamId", d.nodes FROM projects p JOIN diagrams d ON d."projectId" = p.id WHERE p.name = $1`, [`${name} (2)`]);
    expect(rows).toHaveLength(1);
    expect(rows[0].projectId).not.toBe(id);
    expect(rows[0]).toMatchObject({ ownerId: fixtures.member.id, teamId: null, nodes: gatewayRiskNodes });

    await page.getByRole('link', { name: 'Open project', exact: true }).click();
    await expect(page).toHaveURL(/\/diagram\//);
    await page.goto(`${new URL(page.url()).pathname}?tab=assessment`);
    await expect(page.getByRole('cell', { name: 'Incorrect access decision', exact: true })).toBeVisible();

    await page.goto('/dashboard');
    await page.locator('input[type="file"]').setInputFiles({ name: 'other.zip', mimeType: 'application/zip', buffer: Buffer.from('no archive') });
    await expect(page.getByRole('alert').filter({ hasText: 'not a ZIP archive' })).toBeVisible();
  } finally {
    await db.query('DELETE FROM projects WHERE "ownerId" = $1', [fixtures.member.id]);
    await db.end();
    await fixtures.dispose();
  }
});
