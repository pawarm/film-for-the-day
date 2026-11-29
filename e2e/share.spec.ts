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

  test("U03 a refused clipboard says Couldn't copy", async ({ page }) => {
    await openCard(page);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('denied')) },
      });
      document.execCommand = () => false;
    });
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('status')).toHaveText("Couldn't copy");
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  });

  test('U04 a link to another film of the day leads with it', async ({ page }) => {
    await openCard(
      page,
      `?date=${SAMPLE.networkDate}&v=${SAMPLE.fingerprint}&film=tt0081505`
    );
    await expect(page.getByRole('heading', { name: 'The Shining' })).toBeVisible();
    await expect(page).toHaveURL(/film=tt0081505/);
  });

  test('U05 changing day replaces history instead of pushing', async ({ page }) => {
    await openCard(page);
    const length = await page.evaluate(() => history.length);
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page).toHaveURL(/date=2026-11-28/);
    expect(await page.evaluate(() => history.length)).toBe(length);
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page).toHaveURL(/date=2026-11-29/);
    expect(await page.evaluate(() => history.length)).toBe(length);
  });

  test('U06 an empty day drops the film query', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.emptyDate}`);
    await expect(page).toHaveURL(/date=2026-12-02/);
    await expect(page).toHaveURL(new RegExp(`v=${SAMPLE.fingerprint}`));
    expect(new URL(page.url()).search).not.toMatch(/[?&]film=/);
  });
});
