import {
  COLLECTION_DATES_URL,
  dateButton,
  expectAddressDate,
  importSparseList,
  listButton,
  localIso,
  openCard,
  SAMPLE,
  shortDateLabel,
  SPARSE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Boot', () => {
  test('B01 first paint keeps the card’s shape, then names the film', async ({ page }) => {
    const pending = page.goto(`/?date=${SAMPLE.networkDate}`, { waitUntil: 'domcontentloaded' });
    const card = page.locator('main.card');
    await expect(card).toBeVisible();
    await pending;
    await waitForCard(page);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(listButton(page)).toContainText('Library');
  });

  test('B02 no query opens today', async ({ page }) => {
    await page.goto('/');
    await waitForCard(page);
    const today = shortDateLabel(localIso());
    await expect(dateButton(page)).toHaveAttribute(
      'aria-label',
      `Choose a date, currently ${today}`
    );
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
    await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);
    await expect(page).not.toHaveURL(/[?&]date=/);
  });

  test('B03 a bad date query opens today', async ({ page }) => {
    await page.goto('/?date=not-a-date');
    await waitForCard(page);
    const today = shortDateLabel(localIso());
    await expect(dateButton(page)).toHaveAttribute(
      'aria-label',
      `Choose a date, currently ${today}`
    );
    await expect(page).not.toHaveURL(/[?&]date=/);
  });

  test('B04 tab title names the film', async ({ page }) => {
    await openCard(page);
    await expect(page).toHaveTitle(`${SAMPLE.network.title} — Film for the Day`);
  });

  test('B05 Library opens the built-in collection', async ({ page }) => {
    await openCard(page);
    await listButton(page).click();
    await expect(page.getByRole('heading', { name: 'Film for the Day collection' })).toBeVisible();
  });

  test('B06 a home-screen app opens today, not the date in its URL', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', {
        configurable: true,
        get: () => true,
      });
    });
    await page.goto(`/?date=${SAMPLE.networkDate}&film=${SAMPLE.network.id}`);
    await waitForCard(page);
    const today = shortDateLabel(localIso());
    await expect(dateButton(page)).toHaveAttribute(
      'aria-label',
      `Choose a date, currently ${today}`
    );
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]date=/);
  });
});

test.describe('Collection recovery', () => {
  test.use({ serviceWorkers: 'block' });

  test('recovers from a failed first collection download by reloading', async ({ page }) => {
    await page.route(COLLECTION_DATES_URL, (route) => route.abort('connectionreset'), { times: 1 });
    await page.goto('/?date=2026-11-28');

    await expect(page.getByRole('alert')).toHaveText('Couldn’t load the film collection.');
    await expect(page.getByRole('main')).not.toHaveAttribute('aria-busy', 'true');
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expectAddressDate(page, SAMPLE.networkDate);
    const reload = page.getByRole('button', { name: 'Reload page' });
    await Promise.all([page.waitForRequest(COLLECTION_DATES_URL), reload.click()]);

    await waitForCard(page);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(reload).toHaveCount(0);
  });

  test('a failed collection download leaves personal-list picks available', async ({ page }) => {
    await openCard(page);
    await importSparseList(page, true);
    await page.route(COLLECTION_DATES_URL, (route) => route.abort('connectionreset'), { times: 1 });
    await page.goto(`/?date=${SPARSE.emptyDate}`);

    await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page.getByRole('heading', { name: SPARSE.neighbor.title })).toBeVisible();
  });
});
