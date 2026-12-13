import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import {
  importSparseList,
  listButton,
  openCard,
  openYourList,
  watchedButton,
  SPARSE,
  waitForCard,
  markWatched,
} from './app';
import { expect, test } from './fixtures';

async function importFourFilms(page: Page) {
  await openCard(page, `?date=${SPARSE.neighborDate}`);
  await openYourList(page);
  const dataset = JSON.parse(readFileSync('e2e/fixtures/sparse-dates.json', 'utf8'));
  dataset.titles = Array.from({ length: 4 }, (_, i) => ({
    ...dataset.titles[0],
    id: `tt999990${i}`,
    title: `Film ${i + 1}`,
    dates: [
      { kind: 'premiere', date: '12-01', year: 2000, confidence: 'high' },
      { kind: 'premiere', date: '12-02', year: 2000, confidence: 'high' },
    ],
  }));
  dataset.meta.title_count = 4;
  await page.locator('input[type=file]').setInputFiles({
    name: 'four-dates.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(dataset)),
  });
  await expect(page.locator('.dropzone-main')).toHaveText('four-dates.json');
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await waitForCard(page);
  await openYourList(page);
  await page.getByRole('checkbox', { name: 'Include the Film for the Day collection' }).uncheck();
  await listButton(page).click();
  await waitForCard(page);
}

test('seen films persist across reloads, dates and library navigation, and can be restored', async ({
  page,
}) => {
  await importFourFilms(page);
  await expect(page.locator('h1')).toHaveText('Film 1');
  await markWatched(page);
  await expect(page.locator('h1')).toHaveText('Film 2');
  await expect(page.getByText('Film 1 marked as watched.')).toBeVisible();
  await page.reload();
  await waitForCard(page);
  await expect(page.locator('h1')).toHaveText('Film 2');
  await page.getByRole('button', { name: 'Next day', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('No match for 2 December.');
  await listButton(page).click();
  await page.getByRole('tab', { name: 'Watched (1)', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Watched films' })).toBeVisible();
  await page.getByRole('button', { name: 'Film 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Film 1');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Film 1 from Watched', exact: true }).click();
  await listButton(page).click();
  await page.getByRole('button', { name: 'Previous day', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Film 1');
});

test('all matching films are available and exhaustion never loops back', async ({ page }) => {
  await importFourFilms(page);
  for (let i = 1; i <= 4; i++) {
    await expect(page.locator('h1')).toHaveText(`Film ${i}`);
    await markWatched(page);
  }
  await expect(page.locator('h1')).toHaveText('You’ve watched all this day’s picks.');
  await expect(watchedButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo marking Film 4 as watched', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Film 4');
  await markWatched(page);
  await page.reload();
  await waitForCard(page);
  await expect(page.locator('h1')).toHaveText('You’ve watched all this day’s picks.');
  await page.getByRole('button', { name: 'Manage watched films' }).click();
  const seenTab = page.getByRole('tab', { name: 'Watched (4)' });
  await expect(seenTab).toHaveAttribute('aria-selected', 'true');
  await expect(seenTab).toBeFocused();
  await page.getByRole('button', { name: 'Remove Film 4 from Watched', exact: true }).click();
  await listButton(page).click();
  await expect(page.locator('h1')).toHaveText('Film 4');
});

test('watching the last personal match uses the default collection only when enabled', async ({
  page,
}) => {
  await openCard(page, `?date=${SPARSE.neighborDate}`);
  await importSparseList(page, true);
  await expect(page.locator('h1')).toHaveText(SPARSE.neighbor.title);
  await markWatched(page);
  await expect(page.locator('.card-source')).toContainText('From the Film for the Day collection');
  await expect(page.locator('h1')).not.toHaveText(SPARSE.neighbor.title);
  await page.getByRole('button', { name: /^Undo marking/ }).click();
  await expect(page.locator('h1')).toHaveText(SPARSE.neighbor.title);
  await openYourList(page);
  await page.getByRole('checkbox', { name: 'Include the Film for the Day collection' }).uncheck();
  await listButton(page).click();
  await markWatched(page);
  await expect(page.locator('h1')).toHaveText('You’ve watched all this day’s picks.');
});

test('watch history synchronizes between tabs without losing other films', async ({
  page,
  context,
}) => {
  await importFourFilms(page);
  const other = await context.newPage();
  await openCard(other, `?date=${SPARSE.neighborDate}`);
  await markWatched(page);
  await expect(other.locator('h1')).toHaveText('Film 2');
  await markWatched(other);
  await expect(page.locator('h1')).toHaveText('Film 3');
  await listButton(page).click();
  await expect(page.getByRole('tab', { name: 'Watched (2)', exact: true })).toBeVisible();
  await other.close();
});
