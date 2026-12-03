import {
  filmRow,
  importSampleList,
  listButton,
  openCard,
  openFilms,
  SAMPLE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Films list', () => {
  test('L01 sample list opens Add yours', async ({ page }) => {
    await openCard(page);
    await expect(listButton(page)).toContainText('Sample list');
    await listButton(page).click();
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Add yours' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Add your own list' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  });

  test('L02 films tab lists the sample', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await expect(page.getByRole('tab', { name: `Films (${SAMPLE.filmCount})` })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Next date' })).toHaveAttribute('aria-pressed', 'true');
    await expect(filmRow(page, 'Network')).toBeVisible();
  });

  test('L03 back and Escape return to the card', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await page.getByRole('button', { name: /^← / }).click();
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();

    await openFilms(page);
    await page.getByRole('tab', { name: /^Films/ }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
  });

  test('L04 search matches title, local title, director, and says when nothing matches', async ({
    page,
  }) => {
    await openCard(page);
    await openFilms(page);
    const search = page.getByLabel('Search films');
    await expect(search).toHaveAttribute('placeholder', /local title/);

    await search.fill('Network');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('Sieć');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('Lumet');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('zzzz');
    await expect(page.getByText('No films match “zzzz”.')).toBeVisible();
    await expect(filmRow(page, 'Network')).toHaveCount(0);
  });

  test('L05 A–Z and List order, and the choice persists', async ({ page }) => {
    await openCard(page);
    await openFilms(page);

    await page.getByRole('button', { name: 'A–Z' }).click();
    await expect(page.getByRole('button', { name: 'A–Z' })).toHaveAttribute('aria-pressed', 'true');
    const az = await page.locator('.title-row-name').evaluateAll((els) =>
      els.map((el) => (el.childNodes[0].textContent ?? '').trim())
    );
    expect(az.length).toBe(SAMPLE.filmCount);
    expect(az).toEqual(
      [...az].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
    );

    await page.getByRole('button', { name: 'List order' }).click();
    await expect(page.locator('.title-row-name').first()).toContainText(SAMPLE.firstTitle);

    await page.getByRole('button', { name: 'A–Z' }).click();
    await page.reload();
    await openFilms(page);
    await expect(page.getByRole('button', { name: 'A–Z' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('fftd.filmSort'))).toBe('title');
  });

  test('L06 next-date control jumps to that day on the card', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await page.getByLabel('Search films').fill('Grinch');
    await page.getByRole('button', { name: /^Show / }).click();
    await waitForCard(page);
    await expect(page).toHaveURL(/date=2026-12-2[45]/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Grinch/);
  });

  test('future film dates are visible but unavailable to open', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 3, 12));
    await openCard(page);
    await openFilms(page);
    await page.getByLabel('Search films').fill('Grinch');
    await expect(page.getByRole('button', { name: /^2[45] December 2026:/ })).toBeDisabled();
    await filmRow(page, 'Grinch').click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /^2[45] December 2026$/ }).first()
    ).toBeDisabled();
    await expect(page).toHaveURL(/date=2026-11-27/);
  });

  test('a film outside the top recommendations leads when chosen from the list or sheet', async ({ page }) => {
    const film = 'Pirates of the Caribbean: The Curse of the Black Pearl';
    await openCard(page, `?date=${SAMPLE.extrasDate}`);
    const title = page.getByRole('heading', { level: 1 });
    const original = await title.textContent();
    expect(original).not.toBe(film);

    await openFilms(page);
    await page.getByLabel('Search films').fill(film);
    await page.getByRole('button', { name: /^Show 9 July 2026/ }).click();
    await expect(title).toHaveText(film);
    await expect(page).toHaveURL(/film=tt0325980/);

    await page.getByRole('button', { name: /^Also,/ }).click();
    await expect(title).not.toHaveText(film);
    await openFilms(page);
    await page.getByLabel('Search films').fill(film);
    await filmRow(page, film).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Go to 9 July 2026' }).click();
    await expect(title).toHaveText(film);

    await page.getByRole('button', { name: /^Choose a date/ }).click();
    await page.getByRole('gridcell', { name: /^Thursday 9 July 2026/ }).click();
    await expect(title).toHaveText(original!);
  });

  test('L07 a film row opens the sheet', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    await filmRow(page, 'Network').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Network/ })).toBeVisible();
  });

  test('L08 an imported list opens on Films', async ({ page }) => {
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await listButton(page).click();
    await expect(page.getByRole('tab', { name: `Films (${SAMPLE.filmCount})` })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.getByLabel('Search films')).toBeVisible();
  });
});
