import { openCard, SAMPLE } from './app';
import { expect, test } from './fixtures';

test.describe('Share and URL', () => {
  test('U01 address bar names the day, fingerprint, and lead film', async ({ page }) => {
    await openCard(page);
    await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
    await expect(page).toHaveURL(new RegExp(`v=${SAMPLE.fingerprint}`));
    await expect(page).toHaveURL(new RegExp(`film=${SAMPLE.network.id}`));
    expect(new URL(page.url()).search).not.toMatch(/[?&]list=/);
  });

  test('U02 Copy link copies the address bar', async ({ page }) => {
    await openCard(page);
    const url = page.url();
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  });

  test('U04 a link to another film of the day leads with it', async ({ page }) => {
    await openCard(
      page,
      `?date=${SAMPLE.networkDate}&v=${SAMPLE.fingerprint}&film=tt0081505`
    );
    await expect(page.getByRole('heading', { name: 'The Shining' })).toBeVisible();
    await expect(page).toHaveURL(/film=tt0081505/);
  });
});
