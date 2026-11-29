import { dateButton, listButton, openCard } from './app';
import { expect, test } from './fixtures';

test.use({ viewport: { width: 375, height: 812 } });

test.describe('Layout', () => {
  test('X02 phone width keeps one top-bar line', async ({ page }) => {
    await openCard(page);
    await expect(page.locator('.topbar-hint')).toBeHidden();
    await expect(listButton(page)).toBeVisible();
    await expect(dateButton(page)).toBeVisible();

    const date = await dateButton(page).boundingBox();
    const appearance = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
    expect(date).toBeTruthy();
    expect(appearance).toBeTruthy();
    expect(Math.abs(date!.y - appearance!.y)).toBeLessThan(10);
  });
});
