import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  webServer: process.env.E2E_START_SERVER === '1' ? {
    command: 'yarn dev',
    url: new URL('/login', baseURL).href,
    timeout: 120_000,
    reuseExistingServer: false,
  } : undefined,
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH },
    trace: 'retain-on-failure',
  },
});
