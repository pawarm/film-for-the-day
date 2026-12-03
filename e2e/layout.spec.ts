import {
  addLocalDays,
  alsoButton,
  dateButton,
  importSparseList,
  listButton,
  localIso,
  openCard,
  SAMPLE,
  SPARSE,
  swipeCard,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Layout', () => {
  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test('X02 phone width keeps one top-bar line', async ({ page }) => {
      await openCard(page);
      await expect(page.locator('.topbar-hint')).toBeHidden();
      await expect(page.locator('.topbar-list-name')).toBeHidden();
      await expect(page.locator('.topbar-list-icon')).toBeVisible();
      await expect(listButton(page)).toBeVisible();
      await expect(dateButton(page)).toBeVisible();

      const date = await dateButton(page).boundingBox();
      const appearance = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
      expect(date).toBeTruthy();
      expect(appearance).toBeTruthy();
      expect(Math.abs(date!.y - appearance!.y)).toBeLessThan(10);
    });

    test('X03 the closest-film unit keeps its comma', async ({ page }) => {
      await openCard(page);
      await importSparseList(page);
      await openCard(page, `?date=${SPARSE.emptyDate}`);
      await expect(page.locator('.card-reason-unit')).toHaveText('One, the day before.');
    });

    test('X05 the date is weekday, day and month, and the week strip stays off', async ({ page }) => {
      await page.goto('/');
      await waitForCard(page);
      const [year, month, day] = localIso().split('-').map(Number);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const weekday = weekdays[new Date(year, month - 1, day).getDay()];
      await expect(page.locator('.date-label-compact')).toHaveText(
        `${weekday} ${day} ${months[month - 1]}`
      );
      await expect(page.locator('.date-label-full')).toBeHidden();
      await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);

      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      await expect(page.getByRole('button', { name: /Back to today/ })).toBeHidden();
      await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);
    });

    test('X06 day arrows sit at the page edges, details is an icon', async ({ page }) => {
      await openCard(page);
      const nav = page.locator('.day-nav');
      const prev = page.getByRole('button', { name: 'Previous day' });
      const next = page.getByRole('button', { name: 'Next day' });
      const details = page.getByRole('button', { name: 'Hide details' });
      const navBox = await nav.boundingBox();
      const prevBox = await prev.boundingBox();
      const nextBox = await next.boundingBox();
      expect(navBox).toBeTruthy();
      expect(prevBox).toBeTruthy();
      expect(nextBox).toBeTruthy();
      expect(prevBox!.x).toBeLessThan(navBox!.x + 16);
      expect(nextBox!.x + nextBox!.width).toBeGreaterThan(navBox!.x + navBox!.width - 16);
      await expect(page.locator('.day-nav-toggle-label')).toBeHidden();
      await expect(page.locator('.day-nav-toggle-icon')).toBeVisible();
      expect((await details.boundingBox())!.width).toBeLessThan(60);
    });

    test('X07 Also stacks the label above the next title', async ({ page }) => {
      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      const also = alsoButton(page);
      await expect(also).toBeVisible();
      const label = also.locator('.day-nav-another-label');
      const title = also.locator('.day-nav-another-title');
      const labelBox = await label.boundingBox();
      const titleBox = await title.boundingBox();
      expect(labelBox).toBeTruthy();
      expect(titleBox).toBeTruthy();
      expect(titleBox!.y).toBeGreaterThan(labelBox!.y + 4);
    });
  });

  test('the installed phone app shows the day strip away from today', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await openCard(page, '');

    const strip = page.locator('.day-strip');
    await expect(strip).toBeHidden();
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page).toHaveURL(/date=2026-11-28/);
    await expect(strip).toBeVisible();
    await expect(strip).toHaveCSS('opacity', '1');
    await expect(strip.getByRole('button', { name: /28 November/ })).toHaveAttribute('aria-current', 'date');
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');

    await strip.getByRole('button', { name: /, today$/ }).click();
    await expect(page).not.toHaveURL(/[?&]date=/);
    await expect(strip).toBeHidden();
  });

  test.describe('narrow window', () => {
    test.use({ viewport: { width: 640, height: 800 } });

    test('X09 a mid width keeps one top-bar line', async ({ page }) => {
      await openCard(page, `?date=${addLocalDays(-1)}`);
      await expect(page.getByRole('button', { name: /Back to today/ })).toBeHidden();
      await expect(page.locator('.topbar-hint')).toBeHidden();
      await expect(page.locator('.topbar-list-name')).toBeVisible();
      await expect(page.locator('.date-label-full')).toBeVisible();

      const date = await dateButton(page).boundingBox();
      const appearance = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
      expect(date).toBeTruthy();
      expect(appearance).toBeTruthy();
      expect(Math.abs(date!.y - appearance!.y)).toBeLessThan(10);
      await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    });
  });

  test('X08 details is an icon next to Also, not a second label', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await expect(alsoButton(page)).toBeVisible();
    await expect(page.locator('.day-nav-toggle-label')).toBeHidden();
    await expect(page.locator('.day-nav-toggle-icon')).toBeVisible();
    await expect(page.locator('.day-nav-another-title')).not.toHaveCSS('text-transform', 'uppercase');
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
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    await page.getByRole('button', { name: /^Home country/ }).click();
    const strip = await page.locator('.day-strip').boundingBox();
    const menu = await page.locator('.home-switch .home-menu').boundingBox();
    expect(strip).toBeTruthy();
    expect(menu).toBeTruthy();
    expect(menu!.y).toBeGreaterThanOrEqual(strip!.y + strip!.height - 2);
  });
});
