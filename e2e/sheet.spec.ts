import { filmRow, listButton, openCard, openFilms } from './app';
import { expect, test } from './fixtures';

async function openNetworkSheet(page: Parameters<typeof openCard>[0]) {
  await openCard(page);
  await openFilms(page);
  await page.getByLabel('Search films').fill('Network');
  await filmRow(page, 'Network').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Network/ })).toBeVisible();
}

test.describe('Film sheet', () => {
  test('S01 sheet is a modal with credits and links', async ({ page }) => {
    await openNetworkSheet(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog.getByRole('definition').filter({ hasText: 'Sidney Lumet' })).toBeVisible();
    await expect(dialog.getByRole('definition').filter({ hasText: '2h 1m' })).toBeVisible();
    await expect(dialog.getByText(/anchorman/)).toBeVisible();
    await expect(
      dialog.getByRole('link', { name: 'IMDb', exact: true }).locator('img.service-logo')
    ).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Letterboxd/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /TMDB/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Wikipedia/ })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Filmweb/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /Dates/ })).toHaveCount(0);
  });

  test('marking a film watched in Library leaves today’s ticket open', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
    await openCard(page, '');
    await expect(page.locator('.card-title')).toHaveText('Network');
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    const row = filmRow(page, 'Network');
    await row.press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Mark as watched' }).press('Enter');
    const watched = dialog.getByRole('button', { name: 'Watched', exact: true });
    await expect(watched).toBeDisabled();
    await expect(watched).toBeFocused();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(row).toContainText('Watched');
    await expect(page.getByRole('tab', { name: 'Watched (1)', exact: true })).toBeVisible();

    await listButton(page).click();
    await expect(page.locator('.card-title')).not.toHaveText('Network');
    await expect(page.getByRole('group', { name: 'Film actions' })).toBeVisible();
  });

  test('S07 focus stays in the sheet and Escape restores it', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    const row = filmRow(page, 'Network');
    await row.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toBeFocused();
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    const watched = dialog.getByRole('button', { name: 'Mark as watched' });
    const trailer = dialog.getByRole('link', { name: 'Find trailer on YouTube' });
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(watched).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(trailer).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(row).toBeFocused();
  });

  test('closing details returns focus to a result activated without moving focus first', async ({
    page,
  }) => {
    await openCard(page);
    await openFilms(page);
    const search = page.getByRole('searchbox', { name: 'Search films' });
    await search.fill('Network');
    await expect(search).toBeFocused();

    const row = filmRow(page, 'Network');
    await row.dispatchEvent('click');
    const dialog = page.getByRole('dialog', { name: /Network/ });
    await expect(dialog).toBeFocused();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toBeFocused();
  });

  test('the revealed film title opens the same sheet without leaving the selected day', async ({
    page,
  }) => {
    await openCard(page);
    const cardUrl = page.url();
    const title = page
      .getByRole('heading', { level: 1 })
      .getByRole('button', { name: 'Network', exact: true });
    await expect(page.getByRole('button', { name: 'Film details', exact: true })).toHaveCount(0);
    const dialog = page.getByRole('dialog', { name: /Network/ });

    await title.focus();
    await title.press('Enter');
    await expect(dialog.getByText('Sidney Lumet')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Mark as watched' })).toHaveCount(0);
    await expect(dialog.getByRole('heading', { name: /Dates/ })).toHaveCount(0);
    await expect(page).toHaveURL(cardUrl);

    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(title).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Network');

    await page.goForward();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('tablist', { name: 'List view' })).toHaveCount(0);
  });

  test('Library accepts the first click while film details are fading out', async ({ page }) => {
    await openCard(page);
    const library = listButton(page);
    const target = (await library.boundingBox())!;
    await page.getByRole('heading', { level: 1 }).getByRole('button').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    await expect(page.getByRole('tablist', { name: 'List view' })).toBeVisible();
  });

  test('Back returns from details through the Library to the ticket, and Forward restores the search', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/previous-page', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<h1>Previous page</h1>',
      })
    );
    await page.goto('/previous-page');
    await openCard(page);
    await openFilms(page);
    const search = page.getByLabel('Search films');
    await search.fill('a');
    const row = page.locator('.title-row').nth(40);
    await row.scrollIntoViewIfNeeded();
    await row.focus();
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeGreaterThan(0);
    const cardUrl = page.url();

    await row.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(cardUrl);
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(search).toHaveValue('a');
    await expect(row).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollY);

    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Network' })).toBeVisible();
    await expect(page).toHaveURL(cardUrl);
    await expect(search).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    await page.goForward();
    await expect(search).toHaveValue('a');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollY);

    await page.goForward();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(search).toHaveValue('a');
  });
});
