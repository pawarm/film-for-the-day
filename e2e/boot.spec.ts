import { dateButton, listButton, localIso, openCard, SAMPLE, shortDateLabel, waitForCard } from './app';
import { expect, test } from './fixtures';

test.describe('Boot', () => {
  test('B01 first paint keeps the card’s shape, then names the film', async ({ page }) => {
    const pending = page.goto(`/?date=${SAMPLE.networkDate}`, { waitUntil: 'domcontentloaded' });
    const card = page.locator('main.card');
    await expect(card).toBeVisible();
    await pending;
    await waitForCard(page);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(listButton(page)).toContainText('Sample list');
  });

  test('B02 no query opens today', async ({ page }) => {
    await page.goto('/');
    await waitForCard(page);
    const today = shortDateLabel(localIso());
    await expect(dateButton(page)).toHaveAttribute('aria-label', `Choose a date, currently ${today}`);
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
    await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);
    await expect(page).not.toHaveURL(/[?&]date=/);
  });

  test('B03 a bad date query opens today', async ({ page }) => {
    await page.goto('/?date=not-a-date');
    await waitForCard(page);
    const today = shortDateLabel(localIso());
    await expect(dateButton(page)).toHaveAttribute('aria-label', `Choose a date, currently ${today}`);
    await expect(page).not.toHaveURL(/[?&]date=/);
  });

  test('B04 tab title names the film', async ({ page }) => {
    await openCard(page);
    await expect(page).toHaveTitle(`${SAMPLE.network.title} — Film for the Day`);
  });

  test('B05 the sample list invites you to add yours', async ({ page }) => {
    await openCard(page);
    await expect(listButton(page)).toHaveAttribute('aria-label', 'Sample list · add yours');
    const hint = page.locator('.topbar-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(' · add yours');
    const gap = await hint.evaluate((el) => {
      const text = el.firstChild;
      if (!text) return { before: 0, after: 0 };
      const before = document.createRange();
      before.setStart(text, 0);
      before.setEnd(text, 1);
      const after = document.createRange();
      after.setStart(text, 2);
      after.setEnd(text, 3);
      return {
        before: before.getBoundingClientRect().width,
        after: after.getBoundingClientRect().width,
      };
    });
    expect(gap.before).toBeGreaterThan(0);
    expect(gap.before).toBeCloseTo(gap.after, 0);
  });

  test('B06 a home-screen app opens today, not the date in its URL', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', {
        configurable: true,
        get: () => true,
      });
    });
    await page.goto(`/?date=${SAMPLE.networkDate}&film=${SAMPLE.network.id}`);
    await waitForCard(page);
    const today = shortDateLabel(localIso());
    await expect(dateButton(page)).toHaveAttribute('aria-label', `Choose a date, currently ${today}`);
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]date=/);
  });
});
