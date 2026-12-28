import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';

const run = promisify(execFile);

export async function downloadPdfText(page: Page, buttonName: string, filename: RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(filename);
  expect(await download.failure()).toBeNull();

  const { stdout } = await run('pdftotext', ['-layout', await download.path(), '-'], { encoding: 'utf8', timeout: 10_000 });
  return stdout.replace(/\s+/g, ' ').trim();
}
