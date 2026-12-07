import { SAMPLE } from './app';
import { expect, test } from './fixtures';

test.describe('Welcome', () => {
  test.use({ home: null, locale: 'en-US', timezoneId: 'Europe/Warsaw' });

  test('the keyboard can choose a country and start Tonight', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Film for the Day' })).toBeVisible();
    const poland = page.getByRole('radio', { name: 'Poland', exact: true });
    const unitedStates = page.getByRole('radio', { name: 'United States', exact: true });
    await expect(poland).toBeChecked();
    await expect(page.getByRole('button', { name: 'Reveal today’s film' })).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(poland).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(unitedStates).toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('fftd.homeRegion'))).toBeNull();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    const reveal = page.getByRole('button', { name: 'Reveal today’s film' });
    await expect(reveal).toBeFocused();
    await expect(page.getByRole('button', { name: 'Home country, United States' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('fftd.welcomeComplete'))).toBe('yes');
    await page.reload();
    await expect(reveal).toBeVisible();
    await expect(page.getByRole('button', { name: 'Home country, United States' })).toBeVisible();
  });

  test('a dated link opens directly and leaves setup available for later', async ({ page }) => {
    await page.goto(
      `/?date=${SAMPLE.networkDate}&v=${SAMPLE.fingerprint}&film=${SAMPLE.network.id}`
    );
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('fftd.welcomeComplete'))).toBeNull();
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('a tap opens the personal-list import with the chosen country', async ({ page }) => {
      await page.goto('/');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      await page.getByText('World', { exact: true }).tap();
      await expect(page.getByRole('radio', { name: 'World' })).toBeChecked();
      await page.getByRole('button', { name: 'Use your own list instead' }).tap();
      await expect(page.getByRole('heading', { name: 'Add your list' })).toBeFocused();
      await expect(page.getByRole('button', { name: 'Home country, World' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Choose a file to import' })).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('fftd.welcomeComplete'))).toBe('yes');
    });
  });
});
