import { dateButton, listButton, openCard, SAMPLE } from './app';
import { expect, test } from './fixtures';

test.describe('Layout', () => {
  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 812 } });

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

    test('X03 the closest-film unit keeps its comma', async ({ page }) => {
      await openCard(page, `?date=${SAMPLE.emptyDate}`);
      await expect(page.locator('.card-reason-unit')).toHaveText('One, the day before.');
    });
  });

  test('X01 credits sit above the links', async ({ page }) => {
    await openCard(page);
    const meta = await page.locator('.card-meta').boundingBox();
    const links = await page.locator('.card-links').boundingBox();
    expect(meta).toBeTruthy();
    expect(links).toBeTruthy();
    expect(meta!.y + meta!.height).toBeLessThanOrEqual(links!.y + 1);
  });

  test('X04 the home menu drops below the active day strip', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.emptyDate}`);
    await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    await page.getByRole('button', { name: /^Home country/ }).click();
    const strip = await page.locator('.day-strip').boundingBox();
    const menu = await page.locator('.home-switch .home-menu').boundingBox();
    expect(strip).toBeTruthy();
    expect(menu).toBeTruthy();
    expect(menu!.y).toBeGreaterThanOrEqual(strip!.y + strip!.height - 2);
  });
});
