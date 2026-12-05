import { filmRow, openCard, openFilms } from './app';
import { expect, test } from './fixtures';

async function openNetworkSheet(page: Parameters<typeof openCard>[0]) {
  await openCard(page);
  await openFilms(page);
  await page.getByLabel('Search films').fill('Network');
  await filmRow(page, 'Network').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Network/ })).toBeVisible();
}

test.describe('Film sheet', () => {
  test('S01 sheet is a modal with credits and links', async ({ page }) => {
    await openNetworkSheet(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog.getByRole('definition').filter({ hasText: 'Sidney Lumet' })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /IMDb/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Letterboxd/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /TMDB/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Wikipedia/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Filmweb/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /Dates/ })).toHaveCount(0);
  });

  test('S07 focus stays in the sheet and Escape restores it', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    const row = filmRow(page, 'Network');
    await row.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => document.querySelector('.sheet')?.contains(document.activeElement))
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(row).toBeFocused();
  });
});
