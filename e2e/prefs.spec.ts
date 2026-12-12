import { openCard, settingsButton, SAMPLE } from './app';
import { expect, test } from './fixtures';

test.describe('Home and theme', () => {
  test.describe('first-visit home from the browser language', () => {
    test.use({ home: null, timezoneId: 'UTC' });

    for (const [locale, country] of [
      ['en-US', 'United States'],
      ['pl-PL', 'Poland'],
      ['de-DE', 'World'],
    ]) {
      test.describe(locale, () => {
        test.use({ locale });
        test(`H01 defaults to ${country}`, async ({ page }) => {
          await page.goto('/');
          await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
          await settingsButton(page).click();
          await page.getByRole('button', { name: `Home country, ${country}` }).click();
          await expect(page.getByRole('option', { name: country })).toHaveAttribute(
            'aria-selected',
            'true'
          );
        });
      });
    }
  });

  test('H02 home country can change the lead film', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.stAndrew}`);
    await expect(page.getByRole('heading', { name: 'Big', exact: true })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText(/St\. Andrew/);

    await settingsButton(page).click();
    const home = page.getByRole('button', { name: /^Home country/ });
    await expect(home).toHaveAccessibleDescription(
      /built-in collection.*holidays and premieres.*Polish film titles/
    );
    await home.click();
    await page.getByRole('option', { name: 'United States' }).click();
    await settingsButton(page).click();
    await expect(page.getByRole('heading', { name: 'Big', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fargo');
  });

  test('H03 Escape and a click outside close the home menu', async ({ page }) => {
    await openCard(page);
    await settingsButton(page).click();
    const home = page.getByRole('button', { name: /^Home country/ });
    await home.click();
    const menu = page.getByRole('listbox', { name: 'Home country' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(home).toBeFocused();

    await home.click();
    await expect(menu).toBeVisible();
    await page.getByRole('heading', { name: 'Settings', exact: true }).click();
    await expect(menu).toHaveCount(0);

    await home.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Appearance/ })).toBeFocused();
  });

  test('H04 Light, Dark, and Auto apply and persist', async ({ page }) => {
    await openCard(page);
    await settingsButton(page).click();
    const appearance = page.getByRole('button', { name: /^Appearance/ });

    await appearance.click();
    await page.getByRole('option', { name: 'Light', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(appearance).toHaveAttribute('aria-label', 'Appearance, Light');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await settingsButton(page).click();

    await appearance.click();
    await page.getByRole('option', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await appearance.click();
    await page.getByRole('option', { name: /^Auto,/ }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  });

  test('H05 Auto follows the system colour scheme', async ({ page }) => {
    await openCard(page);
    await settingsButton(page).click();
    await page.emulateMedia({ colorScheme: 'light' });
    await expect
      .poll(async () =>
        page.locator('html').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg').trim())
      )
      .toBe('#faf4e3');
    await expect(page.getByRole('button', { name: /^Appearance/ })).toHaveAttribute(
      'aria-label',
      /which is light/
    );

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect
      .poll(async () =>
        page.locator('html').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg').trim())
      )
      .toBe('#0b2533');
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
