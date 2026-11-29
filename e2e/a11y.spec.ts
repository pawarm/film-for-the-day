import { openCard } from './app';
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
});
