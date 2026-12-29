import { expect, test, type Page } from '@playwright/test';
import { readSheet } from 'read-excel-file/node';
import writeXlsxFile, { type Row } from 'write-excel-file/node';
import type { DiagramNode } from '@/types';
import { riskImportSheetName } from '@/utils/riskSpreadsheet';
import { signIn } from './login';
import { seedProductFixtures } from './product-fixtures';
import { gatewayRiskNodes } from './risk-fixture';

const threatName = 'Incorrect access decision';
const otherThreatName = 'Delayed maintenance review';
const reviewDate = '2031-07-14';

const [gateway] = gatewayRiskNodes;
const nodes: DiagramNode[] = [{
  ...gateway,
  data: {
    ...gateway.data,
    threats: [...(gateway.data.threats ?? []), { id: 'other-threat', name: otherThreatName, stride: 'R' }],
    risks: [...(gateway.data.risks ?? []), { id: 'other-risk', threatId: 'other-threat', likelihood: 2, impact: 3, level: 'medium', status: 'open' }],
  },
}];

async function downloadWorkbookPath(page: Page, buttonName: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const filePath = await download.path();
  if (!filePath) throw new Error('Expected downloaded workbook path');
  return filePath;
}

test('risk planning values survive Excel export, preview and import', async ({ page }) => {
  test.setTimeout(90_000);
  const fixtures = await seedProductFixtures({ sharedDiagramNodes: nodes });
  const assessmentUrl = `/diagram/${fixtures.sharedProduct.diagramId}?tab=assessment`;
  const riskRow = page.getByRole('row').filter({ has: page.getByRole('cell', { name: threatName, exact: true }) });
  const otherRisk = page.getByRole('row').filter({ has: page.getByRole('cell', { name: otherThreatName, exact: true }) });
  const importer = page.getByRole('region', { name: 'Import risks from Excel', exact: true });
  const fileInput = importer.getByLabel('Excel file', { exact: true });

  try {
    await signIn(page, fixtures.member);
    await page.goto(assessmentUrl);
    await expect(riskRow).toBeVisible();
    await expect(otherRisk).toBeVisible();

    await test.step('Show bulk actions only when a risk is selected', async () => {
      const selection = riskRow.getByRole('checkbox');
      const clearSelection = page.getByRole('button', { name: 'Clear selection', exact: true });
      await expect(clearSelection).toHaveCount(0);
      await selection.check();
      await expect(clearSelection).toBeVisible();
      await clearSelection.click();
      await expect(selection).not.toBeChecked();
      await expect(clearSelection).toHaveCount(0);
    });

    await test.step('Restore a saved search and sort while advanced options are collapsed', async () => {
      const search = page.getByRole('searchbox', { name: 'Search assessment', exact: true });
      const moreOptions = page.getByText(/^More options/);
      const sort = page.getByRole('combobox', { name: 'Sort by', exact: true });
      await expect(sort).toBeHidden();
      await moreOptions.press('Enter');
      await sort.selectOption('name');
      await moreOptions.press('Enter');
      await expect(moreOptions).toHaveText('More options (1 active)');
      await expect(sort).toBeHidden();
      await search.fill(threatName);
      await expect(otherRisk).toHaveCount(0);

      await page.getByText('Saved views', { exact: true }).press('Enter');
      await page.getByRole('textbox', { name: 'View name' }).fill('Focused risks');
      await page.getByRole('button', { name: 'Save current view', exact: true }).click();
      await expect(page.getByText('Saved views (1)', { exact: true })).toBeVisible();

      await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
      await expect(otherRisk).toBeVisible();
      await expect(moreOptions).toHaveText('More options');
      await page.getByRole('button', { name: 'Apply view Focused risks', exact: true }).click();
      await expect(search).toHaveValue(threatName);
      await expect(otherRisk).toHaveCount(0);
      await expect(moreOptions).toHaveText('More options (1 active)');
      await expect(sort).toBeHidden();
    });

    let exportedPath = '';
    await test.step('Export only the risk matched by the table filter', async () => {
      const transfer = page.getByText('Import and export', { exact: true });
      await expect(page.getByRole('button', { name: 'Export table as XLSX', exact: true })).toBeHidden();
      await transfer.press('Enter');
      exportedPath = await downloadWorkbookPath(page, 'Export table as XLSX');

      const assessmentRows = await readSheet(exportedPath, 'Assessment');
      expect(assessmentRows).toHaveLength(2);
      const header = assessmentRows[0].map((cell) => String(cell ?? ''));
      const values = assessmentRows[1].map((cell) => String(cell ?? ''));
      expect(values[header.indexOf('Threat')]).toBe(threatName);
      expect(values).toContain('High (16)');
    });

    await test.step('Edit the filtered Risk Import sheet and confirm the preview', async () => {
      const importRows = await readSheet(exportedPath, riskImportSheetName);
      expect(importRows).toHaveLength(2);
      const header = importRows[0].map((cell) => String(cell ?? ''));
      const row = importRows[1];
      const readCol = (name: string) => {
        const index = header.indexOf(name);
        if (index < 0) throw new Error(`Missing column: ${name}`);
        return row[index];
      };
      expect([readCol('Component ID'), readCol('Threat ID'), readCol('Risk ID'), readCol('Threat')])
        .toEqual([gateway.id, 'threat', 'risk', threatName]);

      const updatedHeaders = [...header, 'Owner email'];
      const updatedValues = [
        ...row.map((cell, index) => header[index] === 'Review date' ? reviewDate : cell ?? ''),
        fixtures.member.email,
      ];
      const toCell = (value: unknown) => typeof value === 'number'
        ? { value, type: Number as typeof Number }
        : { value: String(value ?? ''), type: String as typeof String };
      const sheetData: Row[] = [
        updatedHeaders.map((heading) => ({ value: heading, type: String })),
        updatedValues.map(toCell),
      ];
      const buffer = await writeXlsxFile(sheetData, { sheet: riskImportSheetName }).toBuffer();
      const upload = {
        name: 'risk-planning.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer,
      };

      await page.getByText('Import and export', { exact: true }).click();
      await page.getByRole('button', { name: 'Import risks from Excel', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Export table as XLSX', exact: true })).toBeHidden();
      await fileInput.setInputFiles(upload);
      await expect(importer.getByRole('cell', { name: 'Update risk', exact: true })).toBeVisible();
      await expect(importer.getByRole('cell', { name: `4 × 4 · Open · ${fixtures.member.name} · ${reviewDate}`, exact: true })).toBeVisible();
      await expect(riskRow.getByRole('cell', { name: reviewDate, exact: true })).toHaveCount(0);

      await importer.getByRole('button', { name: 'Import 1 risk', exact: true }).click();
      await expect(importer.getByRole('status').filter({ hasText: '1 risk imported.' })).toBeVisible();
      await expect(riskRow.getByRole('cell', { name: reviewDate, exact: true })).toBeVisible();

      await fileInput.setInputFiles(upload);
      await expect(importer.getByRole('status').filter({ hasText: 'The file contains no changes.' })).toBeVisible();
      await expect(importer.getByRole('cell', { name: 'Unchanged', exact: true })).toBeVisible();
      await expect(importer.getByRole('button', { name: /^Import \d+ risk/ })).toHaveCount(0);
    });

    await test.step('Verify the import persisted without changing the other risk', async () => {
      await expect.poll(async () => {
        const [node] = await fixtures.readSharedDiagramNodes();
        return node?.data.risks?.map(({ id, ownerUserId, reviewDueOn }) => [id, ownerUserId ?? null, reviewDueOn ?? null]);
      }).toEqual([['risk', fixtures.member.id, reviewDate], ['other-risk', null, null]]);
      await page.reload();
      await expect(riskRow.getByRole('cell', { name: fixtures.member.name, exact: true })).toBeVisible();
      await expect(riskRow.getByRole('cell', { name: reviewDate, exact: true })).toBeVisible();
    });
  } finally {
    await fixtures.dispose();
  }
});
