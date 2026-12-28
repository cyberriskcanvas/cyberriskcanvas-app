import { expect, type Page } from '@playwright/test';

export async function prepareLogin(page: Page) {
  // Start with a CSRF cookie so concurrent session checks during hydration use the same token.
  expect((await page.request.get('/api/auth/csrf')).ok()).toBe(true);
}

export async function submitCredentials(page: Page, email: string, password: string) {
  await page.locator('input[autocomplete="email"]').fill(email);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function signIn(page: Page, user: { email: string; password: string }) {
  await prepareLogin(page);
  await page.goto('/login');
  await submitCredentials(page, user.email, user.password);
  await expect(page).toHaveURL(/\/dashboard$/);
}
