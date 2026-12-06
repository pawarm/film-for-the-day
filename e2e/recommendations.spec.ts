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
  await importSparseList(page, 'Two films', true);
  await openCard(page, `?date=${SPARSE.neighborDate}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
  await expect(page.locator('.card-source')).toContainText('From Two films');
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
  await importSparseList(page, 'Two films', true);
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
  await importSparseList(page, 'Two films', true);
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
