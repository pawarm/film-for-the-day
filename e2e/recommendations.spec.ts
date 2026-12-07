import {
  importSparseList,
  openCard,
  openFilms,
  openYourList,
  SAMPLE,
  SPARSE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test('Own matches take priority and empty days use the default collection', async ({ page }) => {
  await openCard(page);
  await importSparseList(page, true);
  await openCard(page, `?date=${SPARSE.neighborDate}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
  await expect(page.locator('.card-source')).toContainText('From Your list');
  await expect(page).toHaveURL(new RegExp(`v=${SPARSE.fingerprint}`));

  await page.getByRole('button', { name: 'Next day', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/Nothing/);
  await expect(page.locator('.card-source')).toContainText('From Film for the Day collection');
  await expect(page).toHaveURL(new RegExp(`v=${SAMPLE.fingerprint}`));
  await expect(page.locator('.strip-day.is-selected .strip-dot')).toHaveClass(/is-on/);
  await expect(page.locator('.card')).not.toContainText(/Closest:|Next:/);

  // Recommendations leave the imported library intact.
  await openFilms(page);
  await expect(page.getByRole('tab', { name: 'Films (2)', exact: true })).toBeVisible();
});

test('Default recommendations can be disabled, remembered and enabled again', async ({ page }) => {
  await openCard(page);
  await importSparseList(page, true);
  await openCard(page, `?date=${SPARSE.emptyDate}`);
  await openYourList(page);
  const setting = page.getByRole('checkbox', { name: 'Include the Film for the Day collection' });
  await expect(setting).toBeChecked();
  await setting.uncheck();
  await page.getByTitle('Films, your list and settings').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No match for 2 December.');
  await expect(page.locator('.strip-day.is-selected .strip-dot')).not.toHaveClass(/is-on/);
  await page.reload();
  await waitForCard(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No match for 2 December.');
  await openYourList(page);
  await expect(setting).not.toBeChecked();
  await page.getByTitle('Films, your list and settings').click();
  await page
    .getByRole('button', { name: 'Include the Film for the Day collection', exact: true })
    .click();
  await expect(page.locator('.card-source')).toContainText('From Film for the Day collection');
  await expect(page.locator('.card-title')).toBeFocused();
  await page.reload();
  await waitForCard(page);
  await expect(page.locator('.card-source')).toContainText('From Film for the Day collection');
});

test('A default recommendation keeps its film when shared and reloaded', async ({ page }) => {
  await openCard(page);
  await importSparseList(page, true);
  await openCard(page, `?date=${SPARSE.emptyDate}`);
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain(`v=${SAMPLE.fingerprint}`);
  let wikidataRequests = 0;
  await page.route(/wikidata\.org/, (route) => {
    wikidataRequests++;
    return route.abort();
  });
  await page.goto(link);
  await waitForCard(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.locator('.card-source')).toContainText('From Film for the Day collection');
  expect(wikidataRequests).toBe(0);
});

test('a personal wildcard keeps its label when shared and watched', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 2, 14, 12));
  await openCard(page, '?date=2026-03-13');
  await importSparseList(page);
  await openCard(page, '');
  const reason = page.locator('.card-reason');
  await expect(reason).toHaveText('A wildcard for tonight');
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).searchParams.get('fallback')).toBe('wildcard');
  await page.goto(link);
  await waitForCard(page);
  await expect(reason).toHaveText('A wildcard for tonight');
  await page.getByRole('button', { name: 'Watched today' }).click();
  await page.reload();
  await waitForCard(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByText('Today’s film watched. See you tomorrow.')).toBeVisible();
  await expect(reason).toHaveText('A wildcard for tonight');
});
