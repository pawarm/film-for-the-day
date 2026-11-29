import { dateButton, filmRow, openCard, openFilms, SAMPLE, waitForCard } from './app';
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
  });

  test('S03 a date in the sheet jumps to the card', async ({ page }) => {
    await openNetworkSheet(page);
    await page.locator('.fact-row:not(.is-on-day) .fact-day').first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await waitForCard(page);
    await expect(page).not.toHaveURL(new RegExp(`date=${SAMPLE.networkDate}(?:&|$)`));
    await expect(dateButton(page)).toBeVisible();
  });

  test('S04 S06 hide leaves the date in place; show puts it back', async ({ page }) => {
    await openNetworkSheet(page);
    const row = page.locator('.fact-row:not(.is-on-day)').first();
    const main = (await row.locator('.fact-main').textContent())?.trim() ?? '';
    expect(main).not.toBe('');
    await row.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(row).toHaveClass(/is-hidden/);
    await expect(row.getByText(/hidden/)).toBeVisible();
    await expect(row.getByRole('button', { name: 'Show', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    await filmRow(page, 'Network').click();
    const hidden = page.locator('.fact-row.is-hidden').filter({ hasText: main });
    await expect(hidden).toBeVisible();

    await hidden.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(hidden).toHaveCount(0);
    await expect(page.getByRole('dialog').getByText(main).first()).toBeVisible();
  });
});
