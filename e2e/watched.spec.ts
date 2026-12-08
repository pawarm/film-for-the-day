import type { Page } from '@playwright/test';
import { importSparseList, listButton, openCard, SAMPLE, watchedButton, markWatched } from './app';
import { expect, test } from './fixtures';

const completion = (page: Page) =>
  page.getByText('Today’s film watched. See you tomorrow.', { exact: true });

async function openToday(page: Page) {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await openCard(page, '');
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
}

test('watching today closes the day and keeps its card and sharing link after reload', async ({
  page,
}) => {
  await openToday(page);
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(watchedButton(page)).toHaveCount(0);
  await page.reload();
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await listButton(page).click();
  await page.getByRole('tab', { name: 'Watched (1)', exact: true }).click();
  await expect(page.getByText(SAMPLE.network.title, { exact: true })).toBeVisible();
  await listButton(page).click();
  await expect(completion(page)).toBeVisible();
  await page.getByRole('button', { name: 'Copy film link', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    `film=${SAMPLE.network.id}`
  );
});

test('an immediate reload during completion still restores the closed day', async ({ page }) => {
  await openToday(page);
  await markWatched(page);
  await page.reload();
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
});

test('undo reopens the same film and removes the seen mark', async ({ page }) => {
  await openToday(page);
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await page.getByRole('button', { name: 'Undo watching today', exact: true }).click();
  await expect(completion(page)).toHaveCount(0);
  await expect(watchedButton(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await page.reload();
  await expect(watchedButton(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
});

test('a new local day starts a fresh reveal and archive cards can be marked watched', async ({
  page,
}) => {
  await openToday(page);
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button', { name: 'Read the clue', exact: true })).toBeVisible();
  await expect(completion(page)).toHaveCount(0);
  await openCard(page, `?date=${SAMPLE.extrasDate}`);
  await expect(watchedButton(page)).toBeVisible();
  await expect(completion(page)).toHaveCount(0);
});

test('changing the personal list keeps the completed card for today', async ({ page }) => {
  await openToday(page);
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await importSparseList(page);
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await page.reload();
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
});

test('completed days synchronize between tabs and can be reopened through Watched', async ({
  page,
  context,
}) => {
  await openToday(page);
  const other = await context.newPage();
  await openToday(other);
  await markWatched(page);
  await expect(completion(other)).toBeVisible();
  await expect(watchedButton(other)).toHaveCount(0);
  await listButton(other).click();
  await other.getByRole('tab', { name: 'Watched (1)', exact: true }).click();
  await other
    .getByRole('button', { name: `Remove ${SAMPLE.network.title} from Watched`, exact: true })
    .click();
  await expect(completion(page)).toHaveCount(0);
  await expect(watchedButton(page)).toBeVisible();
  await other.close();
});

test('a direct link can open another film after completing the day', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 12));
  await openCard(page, '');
  const first = await page.locator('.card-title').innerText();
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await page.goto(`/?date=${SAMPLE.christmasEve}&v=legacy&film=tt0319343`);
  await expect(page.locator('.card-title')).toHaveText('Elf');
  await expect(completion(page)).toHaveCount(0);
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-title')).toHaveText(first);
});

test('the completed card restores its leading reason after reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 6, 9, 12));
  await openCard(page, '');
  await expect(page.locator('.card-title')).toHaveText('Come and See');
  const reason = await page.locator('.card-reason').innerText();
  await markWatched(page);
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-reason')).toHaveText(reason);
  await page.reload();
  await expect(completion(page)).toBeVisible();
  await expect(page.locator('.card-reason')).toHaveText(reason);
});
