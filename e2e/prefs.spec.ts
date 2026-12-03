import { openCard, SAMPLE, waitForCard } from './app';
import { expect, test } from './fixtures';

test.describe('Home and theme', () => {
  test.describe('first-visit home from the browser language', () => {
    test.use({ home: null });

    test.describe('en-US', () => {
      test.use({ locale: 'en-US' });
      test('H01 English (US) guesses the United States', async ({ page }) => {
        await page.goto('/');
        await waitForCard(page);
        await expect(page.getByRole('button', { name: /^Home country/ })).toHaveAttribute(
          'aria-label',
          'Home country, United States'
        );
      });
    });

    test.describe('pl', () => {
      test.use({ locale: 'pl-PL' });
      test('H01 Polish guesses Poland', async ({ page }) => {
        await page.goto('/');
        await waitForCard(page);
        await expect(page.getByRole('button', { name: /^Home country/ })).toHaveAttribute(
          'aria-label',
          'Home country, Poland'
        );
      });
    });

    test.describe('de', () => {
      test.use({ locale: 'de-DE' });
      test('H01 an unknown language guesses World', async ({ page }) => {
        await page.goto('/');
        await waitForCard(page);
        await expect(page.getByRole('button', { name: /^Home country/ })).toHaveAttribute(
          'aria-label',
          'Home country, World'
        );
      });
    });
  });

  test('H02 home country can change the lead film', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.stAndrew}`);
    await expect(page.getByRole('heading', { name: 'Big', exact: true })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText(/St\. Andrew/);

    await page.getByRole('button', { name: /^Home country/ }).click();
    await page.getByRole('option', { name: 'United States' }).click();
    await expect(page.getByRole('heading', { name: 'Big', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Big Deal on Madonna Street');
  });

  test('H03 Escape and a click outside close the home menu', async ({ page }) => {
    await openCard(page);
    const home = page.getByRole('button', { name: /^Home country/ });
    await home.click();
    const menu = page.getByRole('listbox', { name: 'Home country' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(home).toBeFocused();

    await home.click();
    await expect(menu).toBeVisible();
    await page.locator('main.card').click({ position: { x: 20, y: 20 } });
    await expect(menu).toHaveCount(0);

    await home.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Appearance/ })).toBeFocused();
  });

  test('H04 Light, Dark, and Auto apply and persist', async ({ page }) => {
    await openCard(page);
    const appearance = page.getByRole('button', { name: /^Appearance/ });

    await appearance.click();
    await page.getByRole('option', { name: 'Light', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(appearance).toHaveAttribute('aria-label', 'Appearance, Light');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await appearance.click();
    await page.getByRole('option', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await appearance.click();
    await page.getByRole('option', { name: /^Auto,/ }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  });

  test('H05 Auto follows the system colour scheme', async ({ page }) => {
    await openCard(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect
      .poll(async () =>
        page.locator('html').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg').trim())
      )
      .toBe('#f7f5f0');
    await expect(page.getByRole('button', { name: /^Appearance/ })).toHaveAttribute(
      'aria-label',
      /which is light/
    );

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect
      .poll(async () =>
        page.locator('html').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg').trim())
      )
      .toBe('#0f1115');
    await expect(page.getByRole('button', { name: /^Appearance/ })).toHaveAttribute(
      'aria-label',
      /which is dark/
    );
  });

  test('H06 a stored Light theme is on the root before the app paints', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fftd.theme', 'light'));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
