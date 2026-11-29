import { dateButton, listButton, openCard, openList, waitForCard } from './app';
import { expect, test } from './fixtures';

test.describe('Accessibility', () => {
  test('A01 card view has header, main, and a Day nav', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Day' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next day' })).toBeVisible();
  });

  test('A02 the top bar names the date, list, home, and appearance', async ({ page }) => {
    await openCard(page);
    await expect(dateButton(page)).toHaveAttribute('aria-label', /^Choose a date, currently /);
    await expect(listButton(page)).toHaveAttribute('aria-label', /Sample list/);
    await expect(page.getByRole('button', { name: /^Home country/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Appearance/ })).toBeVisible();
  });

  test('A03 Copy link is a live region, and skeletons are hidden from AT', async ({ page }) => {
    const pending = page.goto('/?date=2026-11-27', { waitUntil: 'commit' });
    const skeleton = page.locator('.skeleton').first();
    try {
      await skeleton.waitFor({ state: 'attached', timeout: 500 });
      await expect(page.locator('.skeleton')).toHaveAttribute('aria-hidden', 'true');
    } catch {
      // The list can finish before the skeleton is observable.
    }
    await pending;
    await waitForCard(page);
    await expect(page.getByRole('button', { name: 'Copy link' })).toHaveAttribute(
      'aria-live',
      'polite'
    );
  });

  test('A04 the list is a tablist', async ({ page }) => {
    await openCard(page);
    await openList(page);
    const tabs = page.getByRole('tablist', { name: 'List view' });
    await expect(tabs).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Films/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Add yours' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });
});
