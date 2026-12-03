import path from 'node:path';
import {
  DATES_JSON,
  expectAddressDate,
  filmRow,
  importSampleList,
  importSparseList,
  listButton,
  openCard,
  openFilms,
  openList,
  openYourList,
  SAMPLE,
  SPARSE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Your list', () => {
  test('Y01 build with nothing pasted is refused', async ({ page }) => {
    await openCard(page);
    await openList(page);
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Drop a file or paste some IMDb links or IDs first.'
    );
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
  });

  test('Y02 junk paste is refused', async ({ page }) => {
    await openCard(page);
    await openList(page);
    await page.getByRole('textbox', { name: /Or paste IMDb/ }).fill('{');
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByRole('alert')).toContainText(/No films found|Couldn't read that/);
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
  });

  test('Y03 a dates.json backup imports with no network', async ({ page }) => {
    await openCard(page);
    await page.route('https://query.wikidata.org/**', (route) => route.abort());
    await importSampleList(page, 'Friday night');
    await expect(listButton(page)).toHaveText('Friday night');
    await openFilms(page);
    await expect(page.getByRole('tab', { name: `Films (${SAMPLE.filmCount})` })).toBeVisible();
  });

  test('a mobile import confirms the list even when the selected day has no match', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCard(page, `?date=${SPARSE.emptyDate}`);
    const notice = page.getByText('Friday night is ready · 2 films');
    const suggestion = page.getByRole('region', { name: 'From the sample list' });
    await expect(notice).toHaveCount(0);
    await expect(suggestion).toHaveCount(0);

    await importSparseList(page, 'Friday night');
    await expectAddressDate(page, SPARSE.emptyDate);
    await expect(notice).toBeInViewport();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No match for 2 December.');
    await expect(suggestion).toBeInViewport();
    const sampleLink = suggestion.getByRole('link', { name: /on IMDb$/ });
    await expect(sampleLink).toHaveAttribute('href', /^https:\/\/www\.imdb\.com\/title\/tt\d+\/$/);
    await expect(sampleLink).not.toHaveAttribute('href', /tt0074958|tt23289160/);

    await page.getByRole('button', { name: /Godzilla Minus One, the day before/ }).click();
    await expectAddressDate(page, SPARSE.neighborDate);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
    await expect(notice).toHaveCount(0);
    await expect(suggestion).toHaveCount(0);

    await page.getByRole('button', { name: 'Next day' }).click();
    await expectAddressDate(page, SPARSE.emptyDate);
    await expect(notice).toHaveCount(0);
  });

  test('Y04 naming the list sample stores it as my-sample', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles(DATES_JSON);
    await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('sample');
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await waitForCard(page);
    await expect(listButton(page)).toHaveText('sample');
    await openYourList(page);
    await expect(page.locator('.list-row-name')).toHaveText('sample');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    expect((await downloadPromise).suggestedFilename()).toBe('my-sample-dates.json');
  });

  test('Y05 Enter on the dropzone opens a file picker', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /Choose a file to import/ }).focus();
    await page.keyboard.press('Enter');
    const chooser = await chooserPromise;
    await chooser.setFiles(DATES_JSON);
    await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
    await expect(page.getByRole('textbox', { name: /Or paste IMDb/ })).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Restore backup' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
  });

  test('a chosen file stays out of the paste box, and pasted text takes over', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles(DATES_JSON);
    await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
    const paste = page.getByRole('textbox', { name: /Or paste IMDb/ });
    await expect(paste).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Restore backup' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();

    await paste.fill('tt0133093');
    const note = page.getByText('The pasted text will be used. Clear it to use dates.json.');
    await expect(note).toBeVisible();
    await expect(page.getByRole('button', { name: 'Build list' })).toBeVisible();
    await expect(paste).toHaveValue('tt0133093');

    await paste.fill('');
    await expect(note).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Restore backup' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
  });

  test('Y06 a TV-only CSV is refused', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles({
      name: 'series.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'Const,Title,Year,Title Type\ntt0944947,Game of Thrones,2011,TV Series\n'
      ),
    });
    await expect(page.locator('.dropzone-main')).toHaveText('series.csv');
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Everything in there is a TV series. Only films can be added.'
    );
    await expect(page.getByRole('heading', { name: 'Sample list' })).toBeVisible();
  });

  test('Y08 the current list appears first and replacement is opt-in', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await openYourList(page);
    await expect(page.getByRole('button', { name: 'Download backup' })).toBeInViewport();
    await expect(page.getByRole('heading', { name: 'Replace your list' })).toHaveCount(0);
    const replace = page.getByRole('button', { name: 'Replace list…' });
    await expect(replace).toHaveAttribute('aria-expanded', 'false');
    await replace.click();
    await expect(page.getByRole('heading', { name: 'Replace your list' })).toBeVisible();
    await expect(page.getByText(/takes the place of “Friday night”/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Friday night');
  });

  test('a failed Letterboxd lookup keeps the current list and retries the selected file', async ({ page }) => {
    await openCard(page);
    await importSparseList(page, 'Friday night');
    await openYourList(page);
    await page.getByRole('button', { name: 'Replace list…' }).click();
    await page.locator('input[type=file]').setInputFiles({
      name: 'new-list.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Name,Year\nThe Shawshank Redemption,1994\n'),
    });
    await expect(page.locator('.dropzone-main')).toHaveText('new-list.csv');

    let wikidataAvailable = false;
    await page.route('https://query.wikidata.org/**', (route) => {
      if (!wikidataAvailable) return route.abort();
      const query = new URLSearchParams(route.request().postData() ?? '').get('query');
      const bindings = query?.includes('EntitySearch') ? [{ imdb: { value: 'tt0111161' } }] : [];
      return route.fulfill({ json: { results: { bindings } } });
    });
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByText('Retrying the Wikidata request…')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Couldn’t reach Wikidata. Your current list is safe.', {
      timeout: 15_000,
    });
    await expect(listButton(page)).toHaveText('Friday night');
    await expect(page.locator('.dropzone-main')).toHaveText('new-list.csv');

    wikidataAvailable = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await waitForCard(page);
    await expect(listButton(page)).toHaveText('new-list');
  });

  test('Y09 rename can cancel or save', async ({ page }) => {
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await openYourList(page);
    await page.getByRole('button', { name: 'Rename' }).click();
    const name = page.getByRole('textbox', { name: 'List name' });
    await name.fill('Saturday');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.list-row-name')).toHaveText('Friday night');
    await expect(listButton(page)).toHaveText('Friday night');

    await page.getByRole('button', { name: 'Rename' }).click();
    const saved = page.getByRole('textbox', { name: 'List name' });
    await saved.fill('Saturday night');
    await saved.press('Enter');
    await expect(page.locator('.list-row-name')).toHaveText('Saturday night');
    await expect(listButton(page)).toHaveText('Saturday night');
    await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();

    await page.getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('textbox', { name: 'List name' }).fill('Sunday night');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.list-row-name')).toHaveText('Sunday night');
    await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
  });

  test('Y10 remove asks, Keep does nothing, Yes brings the sample back', async ({ page }) => {
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await openYourList(page);
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('alert')).toContainText(/go back to the sample/);
    await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('button', { name: 'Yes, remove' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove' })).toBeFocused();
    await expect(listButton(page)).toHaveText('Friday night');

    await page.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('button', { name: 'Yes, remove' }).click();
    await expect(listButton(page)).toContainText('Sample list');
    await expect(page.getByRole('heading', { name: 'Add your own list' })).toBeFocused();
  });

  test('Y11 download backup omits hidden dates and restores in a fresh browser', async ({
    page,
    browser,
  }) => {
    await openCard(page);
    await importSampleList(page, 'Friday night');
    await openFilms(page);
    await page.getByLabel('Search films').fill('Network');
    await filmRow(page, 'Network').click();
    const row = page.locator('.fact-row:not(.is-on-day)').first();
    const main = (await row.locator('.fact-main').textContent())?.trim() ?? '';
    await row.getByRole('button', { name: 'Hide', exact: true }).click();
    await page.getByRole('button', { name: 'Close' }).click();

    await openYourList(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-dates\.json$/);
    const filePath = path.join(test.info().outputDir, download.suggestedFilename());
    await download.saveAs(filePath);

    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem('fftd.homeRegion', 'PL');
    });
    const page2 = await context.newPage();
    await page2.goto(new URL('/', page.url()).href);
    await waitForCard(page2);
    await page2.getByTitle('Films, your list and settings').click();
    await page2.locator('input[type=file]').setInputFiles(filePath);
    await expect(page2.locator('.dropzone-main')).toHaveText(download.suggestedFilename());
    await expect(page2.getByRole('textbox', { name: /Or paste IMDb/ })).toHaveValue('');
    await page2.getByRole('button', { name: 'Restore backup' }).click();
    await waitForCard(page2);

    await page2.getByTitle('Films, your list and settings').click();
    await page2.getByRole('tab', { name: /^Films/ }).click();
    await page2.getByLabel('Search films').fill('Network');
    await filmRow(page2, 'Network').click();
    await expect(page2.locator('.fact-row.is-hidden')).toHaveCount(0);
    await expect(page2.getByRole('dialog').getByText(main).first()).toBeVisible();
    await context.close();
  });
});
