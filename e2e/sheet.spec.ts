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
  test('the date eye is a large tap with a small glyph', async ({ page }) => {
    await openNetworkSheet(page);
    const eye = page.getByRole('button', { name: /^Hide this date/ }).first();
    const size = await eye.evaluate((el) => {
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const box = el.getBoundingClientRect();
      const glyph = el.querySelector('svg')!.getBoundingClientRect();
      return { w: box.width / root, h: box.height / root, gw: glyph.width, gh: glyph.height };
    });
    expect(size.w).toBeCloseTo(2.75, 1);
    expect(size.h).toBeCloseTo(2.75, 1);
    expect(size.gw).toBeLessThanOrEqual(16);
    expect(size.gh).toBeLessThanOrEqual(16);
  });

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

  test('Network’s nationwide premiere appears once with both sources', async ({ page }) => {
    await openNetworkSheet(page);
    const dialog = page.getByRole('dialog');
    const row = dialog.locator('.fact-row').filter({
      has: page.getByRole('button', { name: 'Go to 27 November 2026' }),
    });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('US nationwide premiere');
    await expect(row).toContainText('Sources: TMDB, IMDb');

    await row.getByRole('button', { name: /^Hide this date/ }).click();
    await expect(row).toHaveClass(/is-hidden/);
    await row.getByRole('button', { name: /^Show this date again/ }).click();
    await expect(row).not.toHaveClass(/is-hidden/);
  });

  test('S02 dates are next first, and another country’s premiere is left out', async ({ page }) => {
    await openNetworkSheet(page);
    await expect(page.getByRole('heading', { name: /Dates/ })).toContainText('next first');
    await expect(page.locator('.fact-row').first()).toHaveClass(/is-on-day/);

    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('tab', { name: /^Films/ }).click();
    await page.getByLabel('Search films').fill('Amélie');
    await filmRow(page, 'Amélie').click();
    await expect(page.getByRole('dialog').getByText(/Polish premiere/)).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: /^Home country/ }).click();
    await page.getByRole('option', { name: 'United States' }).click();
    await page.getByLabel('Search films').fill('Amélie');
    await filmRow(page, 'Amélie').click();
    await expect(page.getByRole('dialog').getByText(/Polish premiere/)).toHaveCount(0);
    await expect(page.getByRole('dialog').getByText(/UK premiere/)).toHaveCount(0);
    await expect(page.getByRole('dialog').getByText(/US premiere/)).toBeVisible();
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
    await row.getByRole('button', { name: /^Hide this date/ }).click();
    await expect(row).toHaveClass(/is-hidden/);
    await expect(row.getByText(/hidden/)).toBeVisible();
    await expect(row.getByRole('button', { name: /^Show this date again/ })).toBeVisible();

    await page.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    await filmRow(page, 'Network').click();
    const hidden = page.locator('.fact-row.is-hidden').filter({ hasText: main });
    await expect(hidden).toBeVisible();

    await hidden.getByRole('button', { name: /^Show this date again/ }).click();
    await expect(hidden).toHaveCount(0);
    await expect(page.getByRole('dialog').getByText(main).first()).toBeVisible();
  });

  test('S05 hiding the on-day date says why the film left the day', async ({ page }) => {
    await openNetworkSheet(page);
    const onDayHide = page
      .locator('.fact-row.is-on-day')
      .getByRole('button', { name: /^Hide this date/ });
    const status = page.getByRole('status');
    while ((await onDayHide.count()) > 0 && !(await status.isVisible())) {
      await onDayHide.first().click();
    }
    await expect(status).toContainText(/This film is off .+ because (?:a date is|dates are) hidden/);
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
