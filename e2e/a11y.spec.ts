import { COLLECTION_DATES_URL, dateButton, listButton, openCard, SAMPLE, waitForCard } from './app';
import { expect, test } from './fixtures';

test.describe('Accessibility', () => {
  test('A01 card view has header, main, and a Day nav', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Day' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next day' })).toBeVisible();
  });

  test('A02 the top bar names the date, list, home, and appearance', async ({ page }) => {
    await openCard(page);
    await expect(dateButton(page)).toHaveAttribute('aria-label', /^Choose a date, currently /);
    await expect(listButton(page)).toHaveAccessibleName('Library');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Home country/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Appearance/ })).toBeVisible();
  });

  test('A03 Copy link is a live region, and skeletons are hidden from AT', async ({ page }) => {
    let releaseDates!: () => void;
    const datesPaused = new Promise<void>((resolve) => {
      releaseDates = resolve;
    });
    await page.route(COLLECTION_DATES_URL, async (route) => {
      await datesPaused;
      await route.continue();
    });
    try {
      await Promise.all([
        page.waitForRequest(COLLECTION_DATES_URL),
        page.goto(`/?date=${SAMPLE.networkDate}`, { waitUntil: 'commit' }),
      ]);
      await expect(page.locator('.skeleton').first()).toBeVisible();
      await expect(page.locator('.skeleton:not([aria-hidden="true"])')).toHaveCount(0);
    } finally {
      releaseDates();
    }
    await waitForCard(page);
    await expect(page.getByRole('button', { name: 'Copy film link' })).toHaveAttribute(
      'aria-live',
      'polite'
    );
  });

  test('A04 library tabs use arrow keys and a single Tab stop', async ({ page }) => {
    await openCard(page);
    await listButton(page).press('Enter');
    const library = page.getByRole('main', { name: 'Library' });
    await expect(library.getByRole('heading', { level: 1, name: 'Library' })).toHaveCount(1);
    const tabs = library.getByRole('tablist', { name: 'List view' });
    const films = tabs.getByRole('tab', { name: /^Films/ });
    const addYours = tabs.getByRole('tab', { name: 'Add yours' });
    const seen = tabs.getByRole('tab', { name: /^Watched/ });
    await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1);
    await expect(films).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(library.getByRole('searchbox', { name: 'Search films' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(films).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(addYours).toBeFocused();
    await expect(addYours).toHaveAttribute('aria-selected', 'true');
    const importPanel = page.getByRole('tabpanel', { name: 'Add yours' });
    await expect(importPanel).toHaveAttribute(
      'id',
      (await addYours.getAttribute('aria-controls'))!
    );

    await page.keyboard.press('End');
    await expect(seen).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(films).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(seen).toBeFocused();
    await page.keyboard.press('Home');
    await expect(films).toBeFocused();
    await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('searchbox', { name: 'Search films' })).toBeFocused();
  });

  test('A05 the AI and data disclosure is readable at the bottom of Settings', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await openCard(page);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const about = page.getByRole('main', { name: 'Settings' }).getByRole('region').last();
    await expect(about).toHaveAccessibleName('About');
    await expect(about.getByText(/large language models helped write the code/i)).toBeVisible();
    await expect(about.getByText(/film metadata comes mainly from Wikidata/i)).toBeVisible();
    await expect(about.getByRole('link')).toHaveCount(0);
  });
});
