import { addLocalDays, dateButton, openCard, SAMPLE, shortDateLabel, waitForCard } from './app';
import { expect, test } from './fixtures';

test.describe('Navigation', () => {
  test('N01 day arrows change the card and the query', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page).toHaveURL(/date=2026-11-28/);
    await expect(dateButton(page)).toContainText(shortDateLabel('2026-11-28'));
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page).toHaveURL(/date=2026-11-27/);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
  });

  test('N02 arrow keys change the day on the card', async ({ page }) => {
    await openCard(page);
    await page.locator('main.card').click();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/date=2026-11-28/);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/date=2026-11-27/);
  });

  test('N05 day strip only appears away from today', async ({ page }) => {
    await page.goto('/');
    await waitForCard(page);
    await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);

    await openCard(page, `?date=${SAMPLE.emptyDate}`);
    await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    await expect(page.locator('.strip-day.is-selected')).toHaveAttribute('aria-current', 'date');
  });

  test('N07 Back to today', async ({ page }) => {
    const iso = addLocalDays(6);
    await openCard(page, `?date=${iso}`);
    const back = page.getByRole('button', { name: 'in 6 days · Back to today' });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
    await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);
  });

  test('N09 date control opens an in-page month, not the OS picker', async ({ page }) => {
    await openCard(page);
    await expect(page.locator('input[type=date]')).toHaveCount(0);
    await dateButton(page).click();
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toBeVisible();
    await expect(page.getByRole('grid', { name: 'November 2026' })).toBeVisible();
    await page.getByRole('gridcell', { name: 'Sunday 15 November 2026' }).click();
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toHaveCount(0);
    await expect(page).toHaveURL(/date=2026-11-15/);
    await expect(dateButton(page)).toContainText(shortDateLabel('2026-11-15'));
  });
});
