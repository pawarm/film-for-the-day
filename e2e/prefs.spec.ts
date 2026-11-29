import { openCard, SAMPLE } from './app';
import { expect, test } from './fixtures';

test.describe('Home and theme', () => {
  test('H02 home country can change the lead film', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.stAndrew}`);
    await expect(page.getByRole('heading', { name: 'Big' })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText(/St\. Andrew/);

    await page.getByRole('button', { name: /^Home country/ }).click();
    await page.getByRole('option', { name: 'United States' }).click();
    await expect(page.getByRole('heading', { name: 'Cinderella' })).toBeVisible();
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
});
