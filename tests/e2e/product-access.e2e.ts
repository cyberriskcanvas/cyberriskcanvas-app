import { expect, test } from '@playwright/test';
import { prepareLogin, signIn, submitCredentials } from './login';
import { seedProductFixtures } from './product-fixtures';

let fixtures: Awaited<ReturnType<typeof seedProductFixtures>>;

test.beforeAll(async () => { fixtures = await seedProductFixtures(); });
test.afterAll(async () => { await fixtures?.dispose(); });
const findingsPath = (productId: string) => `/api/projects/${productId}/vulnerabilities`;

test('dashboard requires sign-in and the login form rejects invalid credentials', async ({ page }) => {
  await prepareLogin(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  const [callback] = await Promise.all([
    page.waitForResponse((response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/auth/callback/credentials'),
    submitCredentials(page, fixtures.member.email, 'invalid-password'),
  ]);
  const { url } = await callback.json();
  expect(new URL(url).searchParams.get('error')).toBe('CredentialsSignin');
  await expect(page.getByText('Invalid email or password.')).toBeVisible();
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  const response = await page.request.get(findingsPath(fixtures.sharedProduct.id));
  expect(response.status()).toBe(401);
});

test('team member can filter the portfolio and open a team product', async ({ page }) => {
  await signIn(page, fixtures.member);
  const portfolio = page.getByRole('region', { name: 'Portfolio', exact: true });
  const count = portfolio.locator('div').filter({ has: page.getByText('Products', { exact: true }) }).locator('dd');
  await expect(count).toHaveText('2');

  await page.getByRole('button', { name: 'Table', exact: true }).click();
  const sharedProduct = page.getByRole('link', { name: fixtures.sharedProduct.name, exact: true });
  const personalProduct = page.getByRole('link', { name: fixtures.personalProduct.name, exact: true });
  await expect(sharedProduct).toBeVisible();
  await expect(personalProduct).toBeVisible();
  await expect(page.getByRole('link', { name: fixtures.otherProduct.name, exact: true })).toHaveCount(0);

  await page.getByLabel('Team', { exact: true }).selectOption(fixtures.team.id);
  await expect(count).toHaveText('1');
  await expect(personalProduct).toHaveCount(0);
  await sharedProduct.click();
  await expect(page).toHaveURL(new RegExp(`/diagram/${fixtures.sharedProduct.diagramId}$`));
  await expect(page).toHaveTitle(new RegExp(fixtures.sharedProduct.name));
  const response = await page.request.get(findingsPath(fixtures.sharedProduct.id));
  expect(response.status()).toBe(200);
});

test('account outside the team can see its own product and is denied access to the team product', async ({ page }) => {
  await signIn(page, fixtures.otherAccount);
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.getByRole('link', { name: fixtures.otherProduct.name, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: fixtures.sharedProduct.name, exact: true })).toHaveCount(0);
  expect((await page.request.get(findingsPath(fixtures.otherProduct.id))).status()).toBe(200);

  const response = await page.request.get(findingsPath(fixtures.sharedProduct.id));
  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ error: 'Project not found' });
});
