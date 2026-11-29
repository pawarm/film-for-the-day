import path from 'node:path';
import {
  filmRow,
  importSampleList,
  listButton,
  openCard,
  openFilms,
  openList,
  openYourList,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Your list', () => {
  test('Y01 build with nothing pasted is refused', async ({ page }) => {
    await openCard(page);
    await openList(page);
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Drop a file or paste some IMDb links or IDs first.'
    );
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
  });

  test('Y03 a dates.json backup imports with no network', async ({ page }) => {
    await openCard(page);
    await page.route('https://query.wikidata.org/**', (route) => route.abort());
    await importSampleList(page, 'Friday night');
    await expect(listButton(page)).toHaveText('Friday night');
    await openFilms(page);
    await expect(page.getByRole('tab', { name: 'Films (52)' })).toBeVisible();
  });

  test('Y10 remove asks, Keep does nothing, Yes brings the sample back', async ({ page }) => {
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await openYourList(page);
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('alert')).toContainText(/go back to the sample/);
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('button', { name: 'Yes, remove' })).toHaveCount(0);
    await expect(listButton(page)).toHaveText('Friday night');

    await page.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('button', { name: 'Yes, remove' }).click();
    await expect(listButton(page)).toContainText('Sample list');
  });

  test('Y11 download backup omits hidden dates and restores in a fresh browser', async ({
    page,
    browser,
  }) => {
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    await filmRow(page, 'Network').click();
    const row = page.locator('.fact-row:not(.is-on-day)').first();
    const main = (await row.locator('.fact-main').textContent())?.trim() ?? '';
    await row.getByRole('button', { name: 'Hide', exact: true }).click();
    await page.getByRole('button', { name: 'Close' }).click();

    await openYourList(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-dates\.json$/);
    const filePath = path.join(test.info().outputDir, download.suggestedFilename());
    await download.saveAs(filePath);

    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem('fftd.homeRegion', 'PL');
    });
    const page2 = await context.newPage();
    await page2.goto(new URL('/', page.url()).href);
    await waitForCard(page2);
    await page2.getByTitle('Films, your list and settings').click();
    await page2.locator('input[type=file]').setInputFiles(filePath);
    await expect(page2.locator('.dropzone-main')).toHaveText(download.suggestedFilename());
    await page2.getByRole('button', { name: 'Build list' }).click();
    await waitForCard(page2);

    await page2.getByTitle('Films, your list and settings').click();
    await page2.getByRole('tab', { name: /^Films/ }).click();
    await page2.getByLabel('Search films').fill('Network');
    await filmRow(page2, 'Network').click();
    await expect(page2.locator('.fact-row.is-hidden')).toHaveCount(0);
    await expect(page2.getByRole('dialog').getByText(main).first()).toBeVisible();
    await context.close();
  });
});
