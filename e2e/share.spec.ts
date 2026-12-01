import { importSparseList, localIso, openCard, SAMPLE, SPARSE, waitForCard } from './app';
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
      `?date=${SAMPLE.christmasEve}&v=${SAMPLE.fingerprint}&film=tt0319343`
    );
    await expect(page.getByRole('heading', { name: 'Elf' })).toBeVisible();
    await expect(page).toHaveURL(/film=tt0319343/);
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
    await openCard(page);
    await importSparseList(page);
    await openCard(page, `?date=${SPARSE.emptyDate}`);
    await expect(page).toHaveURL(new RegExp(`date=${SPARSE.emptyDate}`));
    await expect(page).toHaveURL(new RegExp(`v=${SPARSE.fingerprint}`));
    expect(new URL(page.url()).search).not.toMatch(/[?&]film=/);
  });

  test('U07 on today the address bar has no date, and Copy link still names the day', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForCard(page);
    await expect(page).not.toHaveURL(/[?&]date=/);
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      `date=${localIso()}`
    );
  });
});
