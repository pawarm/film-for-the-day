import { filmRow, importSampleList, listButton, openCard, openFilms, SAMPLE } from './app';
import { expect, test } from './fixtures';

test.describe('Films list', () => {
  test('L01 sample list opens Films and offers Add yours', async ({ page }) => {
    await openCard(page);
    await expect(listButton(page)).toContainText('Library');
    await listButton(page).click();
    await expect(page.getByRole('heading', { name: 'Film for the Day collection' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Films/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(filmRow(page, SAMPLE.network.title)).toBeVisible();
    await page.getByRole('tab', { name: 'Add yours' }).click();
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove your list' })).toHaveCount(0);
  });

  test('L02 films tab lists the sample', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    await expect(page.getByRole('tab', { name: `Films (${SAMPLE.filmCount})` })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.getByRole('button', { name: 'List order' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('button', { name: 'Next date' })).toHaveCount(0);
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

  for (const width of [390, 1280]) {
    test(`a Filmweb-only title is visible only with a Polish home at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await openCard(page);
      await openFilms(page);
      await page.getByLabel('Search films').fill('Symetria');
      await expect(filmRow(page, 'Symetria')).toHaveCount(1);

      await page.getByRole('button', { name: /^← / }).click();
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: /^Home country/ }).click();
      await page.getByRole('option', { name: 'United States' }).click();
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await openFilms(page);
      await page.getByLabel('Search films').fill('Symetria');
      await expect(filmRow(page, 'Symetria')).toHaveCount(0);
    });
  }

  test('L04 search matches title, local title, director, and says when nothing matches', async ({
    page,
  }) => {
    await openCard(page);
    await openFilms(page);
    const search = page.getByLabel('Search films');
    await expect(search).toHaveAttribute('placeholder', /local title/);

    await search.fill('Network');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('Network 1976');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await expect(page.locator('.search-count')).toHaveText('1 result');
    await search.fill('Network 1975');
    await expect(page.getByText('No films match “Network 1975”.')).toBeVisible();
    await search.fill('Sieć');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('Lumet');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('Faye Dunaway');
    await expect(filmRow(page, 'Network')).toContainText('Faye Dunaway');
    const count = await page.locator('.title-row').count();
    await expect(page.locator('.search-count')).toHaveText(`${count} results`);
    await search.fill('zzzz');
    await expect(page.getByText('No films match “zzzz”.')).toBeVisible();
    await expect(filmRow(page, 'Network')).toHaveCount(0);
  });

  test('L05 A–Z and List order, and the choice persists', async ({ page }) => {
    await openCard(page);
    await openFilms(page);

    await page.getByRole('button', { name: 'A–Z' }).click();
    await expect(page.getByRole('button', { name: 'A–Z' })).toHaveAttribute('aria-pressed', 'true');
    const az = await page
      .locator('.title-row-name')
      .evaluateAll((els) => els.map((el) => (el.childNodes[0].textContent ?? '').trim()));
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

  test('search finds accent-free titles and tolerates transposed letters in titles and credits', async ({
    page,
  }) => {
    await openCard(page);
    await openFilms(page);
    const search = page.getByLabel('Search films');
    await search.fill('amelie');
    await expect(filmRow(page, 'Amélie')).toBeVisible();
    await search.fill('Netwrok');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill('Sidney Luemt');
    await expect(filmRow(page, 'Network')).toBeVisible();
    await search.fill(SAMPLE.network.id);
    await expect(page.locator('.title-row')).toHaveCount(1);
    await expect(filmRow(page, 'Network')).toBeVisible();
  });

  test('L06 film rows omit dates and a saved next-date sort falls back to list order', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('fftd.filmSort', 'next'));
    await openCard(page);
    await openFilms(page);
    await expect(page.getByRole('button', { name: 'List order' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('.title-row-name').first()).toContainText(SAMPLE.firstTitle);
    await page.getByLabel('Search films').fill('Grinch');
    await expect(filmRow(page, 'Grinch')).toBeVisible();
    await expect(page.locator('.title-rows li').getByRole('button')).toHaveCount(1);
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
    await importSampleList(page);
    await listButton(page).click();
    await expect(page.getByRole('tab', { name: `Films (${SAMPLE.filmCount})` })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.getByLabel('Search films')).toBeVisible();
  });
});
