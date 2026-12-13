import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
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
  openYourList,
  SAMPLE,
  SPARSE,
  SPARSE_DATES,
  TEST_TODAY,
  waitForCard,
  markWatched,
} from './app';
import { expect, test } from './fixtures';

// Each mocked response can schedule another delay. Advance the browser clock
// until the UI responds, leaving the real retry and request logic in place.
async function advanceUntilVisible(page: Page, result: Locator) {
  await expect
    .poll(
      async () => {
        await page.clock.fastForward(6000);
        return result.isVisible();
      },
      { intervals: [50, 100] }
    )
    .toBe(true);
}

test.describe('Your list', () => {
  test('Y01 build with nothing pasted is refused', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    const build = page.getByRole('button', { name: 'Build list' });
    await expect(build).toBeDisabled();
    await expect(build).toHaveAccessibleDescription(/Wikidata/);
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
  });

  test('Y02 junk paste is refused', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.getByRole('textbox', { name: /Or paste IMDb/ }).fill('{');
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByRole('alert')).toContainText(/No films found|Couldn't read that/);
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
  });

  test('an IMDb export keeps its film running time after a reload', async ({ page }) => {
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (input, init) =>
        input === 'https://query.wikidata.org/sparql'
          ? Promise.resolve(Response.json({ results: { bindings: [] } }))
          : fetch(input, init);
    });
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles({
      name: 'imdb-list.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'Const,Title,Year,Runtime (mins),Release Date\ntt0212345,Runtime Test Film,2000,97,2000-11-27\n'
      ),
    });
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByRole('heading', { name: 'Runtime Test Film' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Runtime Test Film' })).toBeVisible();
    await expect(page.locator('.card-meta')).toContainText('1h 37m');
  });

  test('a viewing history backup lives in Watched when there is no personal list', async ({
    page,
  }) => {
    await openCard(page);
    await markWatched(page);
    await expect(
      page.getByRole('status').filter({ hasText: 'Network marked as watched.' })
    ).toBeVisible();

    await openYourList(page);
    const backup = page.getByRole('button', { name: 'Download backup' });
    await expect(backup).toHaveCount(0);
    await page.getByRole('tab', { name: 'Watched (1)' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), backup.click()]);
    const content = JSON.parse(await readFile(await download.path(), 'utf8'));
    expect(content.list).toBeNull();
    expect(content.history.seenFilms).toMatchObject({ [SAMPLE.network.id]: SAMPLE.network.title });
  });

  test('Y03 a dates.json backup imports with no network', async ({ page }) => {
    await openCard(page);
    await page.route('https://query.wikidata.org/**', (route) => route.abort());
    await openYourList(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a backup file' }).click(),
    ]);
    expect(await chooser.element().getAttribute('accept')).toBe('.json');
    await chooser.setFiles(DATES_JSON);
    const restore = page.getByRole('button', { name: 'Restore backup', exact: true });
    await expect(restore).toHaveAccessibleDescription('Backup restore runs in this browser.');
    await restore.click();
    await expect(page.locator('.card-import-notice strong')).toHaveText('Your list is ready');
    await openFilms(page);
    await expect(page.getByRole('tab', { name: `Films (${SAMPLE.filmCount})` })).toBeVisible();
  });

  test('a mobile import confirms the list and shows a full daily recommendation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCard(page, `?date=${SPARSE.emptyDate}`);
    const notice = page.getByText('Your list is ready · 2 films');
    await expect(notice).toHaveCount(0);

    await importSparseList(page, true);
    await expectAddressDate(page, SPARSE.emptyDate);
    await expect(notice).toBeInViewport();
    await expect(page.locator('.card-source')).toContainText(
      'From the Film for the Day collection'
    );
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/No match/);
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeInViewport();

    await page.getByRole('button', { name: 'Previous day' }).click();
    await expectAddressDate(page, SPARSE.neighborDate);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
    await expect(notice).toHaveCount(0);

    await page.getByRole('button', { name: 'Next day' }).click();
    await expectAddressDate(page, SPARSE.emptyDate);
    await expect(notice).toHaveCount(0);
  });

  test('Y04 a bundled backup becomes your list', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles(DATES_JSON);
    await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await waitForCard(page);
    await expect(page.getByText('Your list is ready', { exact: true })).toBeVisible();
    await openYourList(page);
    await expect(page.locator('.list-row-name')).toHaveText('Your list');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    expect((await downloadPromise).suggestedFilename()).toBe('film-for-the-day-backup.json');
  });

  test('one backup restores the list, watched days and hidden films in another browser', async ({
    page,
    browser,
    baseURL,
  }) => {
    await openCard(page, `?date=${SAMPLE.stAndrew}`);
    const hiddenTitle = await page.locator('.card-title').innerText();
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(page.getByRole('button', { name: `Undo hiding ${hiddenTitle}` })).toBeVisible();
    await openCard(page, `?date=${SAMPLE.networkDate}`);
    await importSparseList(page);
    await openCard(page, `?date=${SAMPLE.networkDate}`);
    await markWatched(page);
    await page.clock.setFixedTime(new Date(2026, 11, 1, 12));
    await openCard(page, '');
    await expect(page.locator('.card-title')).toHaveText(SPARSE.neighbor.title);
    await markWatched(page);
    await openYourList(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download backup' }).click(),
    ]);
    const backup = await readFile(await download.path());

    const other = await browser.newPage({ baseURL });
    try {
      await other.clock.setFixedTime(new Date(2026, 11, 2, 12));
      await other.route(/wikidata\.org/, (route) => route.abort());
      await openCard(other, `?date=${SPARSE.neighborDate}`);
      await openYourList(other);
      await other.locator('input[type=file]').setInputFiles({
        name: download.suggestedFilename(),
        mimeType: 'application/json',
        buffer: backup,
      });
      await other.getByRole('button', { name: 'Restore backup' }).click();
      await expect(other.locator('.card-title')).toHaveText(SPARSE.neighbor.title);
      await expect(other.getByText('Watched on this day.')).toBeVisible();
      await other.reload();
      await expect(other.getByText('Watched on this day.')).toBeVisible();
      await openFilms(other);
      await expect(other.getByRole('tab', { name: 'Films (2)', exact: true })).toBeVisible();
      await other.getByRole('tab', { name: 'Watched (2)', exact: true }).click();
      await expect(
        other.getByRole('button', { name: SAMPLE.network.title, exact: true })
      ).toBeVisible();
      await expect(
        other.getByRole('button', { name: SPARSE.neighbor.title, exact: true })
      ).toBeVisible();
      await other.getByRole('tab', { name: 'Hidden (1)', exact: true }).click();
      await expect(other.getByRole('button', { name: `Unhide ${hiddenTitle}` })).toBeVisible();
    } finally {
      await other.close();
    }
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
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
  });

  test('a chosen file stays out of the paste box, and pasted text takes over', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles(DATES_JSON);
    await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
    const paste = page.getByRole('textbox', { name: /Or paste IMDb/ });
    await expect(paste).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Restore backup' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();

    await paste.fill('tt0133093');
    const note = page.getByText('The pasted text will be used. Clear it to use dates.json.');
    await expect(note).toBeVisible();
    await expect(page.getByRole('button', { name: 'Build list' })).toBeVisible();
    await expect(paste).toHaveValue('tt0133093');

    await paste.fill('');
    await expect(note).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Restore backup' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
  });

  test('the import draft survives tab and card navigation', async ({ page }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles(SPARSE_DATES);
    const paste = page.getByRole('textbox', { name: /Or paste IMDb/ });
    await paste.fill('tt0133093');
    await openFilms(page);
    await listButton(page).click();
    await waitForCard(page);
    await openYourList(page);
    await expect(paste).toHaveValue('tt0133093');
    await expect(page.locator('.dropzone-main')).toHaveText('sparse-dates.json');
  });

  test('an import stays stoppable across navigation and cannot overwrite a newer collection', async ({
    page,
    context,
  }) => {
    await openCard(page);
    await openYourList(page);
    await page.locator('input[type=file]').setInputFiles({
      name: 'friday.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Name,Year\nThe Shawshank Redemption,1994\n'),
    });

    let releaseLookup!: () => void;
    const lookupPaused = new Promise<void>((resolve) => {
      releaseLookup = resolve;
    });
    await page.route('https://query.wikidata.org/**', async (route) => {
      await lookupPaused;
      const query = new URLSearchParams(route.request().postData() ?? '').get('query');
      const bindings = query?.includes('EntitySearch') ? [{ imdb: { value: 'tt0111161' } }] : [];
      await route.fulfill({ json: { results: { bindings } } });
    });

    try {
      const lookupStarted = page.waitForRequest('https://query.wikidata.org/**');
      await page.getByRole('button', { name: 'Build list' }).click();
      await lookupStarted;
      await openFilms(page);
      await listButton(page).click();
      await waitForCard(page);
      await openYourList(page);
      await expect(page.getByRole('button', { name: 'Building…' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();
      await expect(page.locator('input[type=file]')).toBeDisabled();

      const other = await context.newPage();
      await other.clock.setFixedTime(new Date(2027, 1, 20, 12));
      await openCard(other);
      await importSparseList(other, true);
      await expect(other.getByText('Your list is ready', { exact: true })).toBeVisible();
      releaseLookup();

      await expect(page.getByRole('alert')).toContainText('Your list changed in another tab.');
      await expect(page.locator('.list-row-name')).toHaveText('Your list');
      await expect(page.locator('.dropzone-main')).toHaveText('friday.csv');
      await page.reload();
      await openYourList(page);
      await expect(page.locator('.list-row-meta')).toContainText('2 films');
    } finally {
      releaseLookup();
    }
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
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
  });

  test('Y08 the current list appears first and replacement is opt-in', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCard(page);
    await importSampleList(page);
    await openYourList(page);
    await expect(page.getByRole('button', { name: 'Download backup' })).toBeInViewport();
    await expect(page.getByRole('heading', { name: 'Replace your list' })).toHaveCount(0);
    const replace = page.getByRole('button', { name: 'Replace list…' });
    await expect(replace).toHaveAttribute('aria-expanded', 'false');
    await replace.click();
    await expect(page.getByRole('heading', { name: 'Replace your list' })).toBeVisible();
    await expect(page.getByText(/replaces your current list/)).toBeVisible();
  });

  test('a failed Letterboxd lookup keeps the current list and retries the selected file', async ({
    page,
  }) => {
    await page.clock.install({ time: TEST_TODAY });
    await openCard(page);
    await importSparseList(page);
    await openYourList(page);
    await page.getByRole('button', { name: 'Replace list…' }).click();
    await page.locator('input[type=file]').setInputFiles({
      name: 'new-list.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Name,Year\nThe Shawshank Redemption,1994\n'),
    });
    await expect(page.locator('.dropzone-main')).toHaveText('new-list.csv');

    let wikidataAvailable = false;
    let attempts = 0;
    await page.route('https://query.wikidata.org/**', (route) => {
      if (!wikidataAvailable) {
        attempts++;
        return route.abort();
      }
      const query = new URLSearchParams(route.request().postData() ?? '').get('query');
      const bindings = query?.includes('EntitySearch') ? [{ imdb: { value: 'tt0111161' } }] : [];
      return route.fulfill({ json: { results: { bindings } } });
    });
    await page.getByRole('button', { name: 'Build list' }).click();
    await expect(page.getByText('Retrying the Wikidata request…')).toBeVisible();
    const alert = page.getByRole('alert');
    await advanceUntilVisible(page, alert);
    expect(attempts).toBe(3);
    await expect(alert).toContainText('Couldn’t reach Wikidata. Your current list is safe.');
    await expect(page.locator('.list-row-meta')).toContainText('2 films');
    await expect(page.locator('.dropzone-main')).toHaveText('new-list.csv');

    wikidataAvailable = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await waitForCard(page);
    await expect(page.getByText('Your list is ready', { exact: true })).toBeVisible();
  });

  test('a replacement with zero matches keeps the saved list and import draft', async ({
    page,
  }) => {
    await page.clock.install({ time: TEST_TODAY });
    await openCard(page);
    await importSparseList(page);
    await openYourList(page);
    await page.getByRole('button', { name: 'Replace list…' }).click();
    await page.locator('input[type=file]').setInputFiles({
      name: 'unmatched.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Name,Year\nAn Unmatched Film,1994\n'),
    });
    await page.route('https://query.wikidata.org/**', (route) =>
      route.fulfill({ json: { results: { bindings: [] } } })
    );
    await page.getByRole('button', { name: 'Build list' }).click();

    const summary = page.getByRole('status').filter({ hasText: 'No films could be added' });
    await advanceUntilVisible(page, summary);
    await expect(summary).toContainText('An Unmatched Film (1994)');
    await expect(page.locator('.list-row-meta')).toContainText('2 films');
    await expect(summary).toContainText('Your current list is safe.');
    await expect(summary).toBeFocused();
    await expect(page.locator('.dropzone-main')).toHaveText('unmatched.csv');
    await expect(page.getByRole('button', { name: 'Build list' })).toBeEnabled();

    await page.reload();
    await openFilms(page);
    await expect(page.getByRole('tab', { name: 'Films (2)', exact: true })).toBeVisible();
    await expect(filmRow(page, SAMPLE.network.title)).toBeVisible();
    await expect(filmRow(page, SPARSE.neighbor.title)).toBeVisible();
  });

  test('Y10 remove asks, Keep does nothing, Yes brings the sample back', async ({ page }) => {
    await openCard(page);
    await importSampleList(page);
    await openYourList(page);
    await page.getByRole('button', { name: 'Remove your list' }).click();
    await expect(page.getByRole('alert')).toContainText(
      /return to the Film for the Day collection/
    );
    await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('button', { name: 'Yes, remove' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove your list' })).toBeFocused();
    await expect(page.locator('.list-row-name')).toHaveText('Your list');

    await page.getByRole('button', { name: 'Remove your list' }).click();
    await page.getByRole('button', { name: 'Yes, remove' }).click();
    await expect(listButton(page)).toContainText('Library');
    await expect(page.getByRole('heading', { name: 'Add your list' })).toBeFocused();
  });

  test('Y11 download backup restores in a fresh browser', async ({ page, browser }) => {
    await openCard(page);
    await importSampleList(page);
    await openYourList(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('film-for-the-day-backup.json');
    const filePath = path.join(test.info().outputDir, download.suggestedFilename());
    await download.saveAs(filePath);

    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem('fftd.homeRegion', 'PL');
    });
    const page2 = await context.newPage();
    await page2.goto(new URL('/', page.url()).href);
    await waitForCard(page2);
    await openYourList(page2);
    await page2.locator('input[type=file]').setInputFiles(filePath);
    await expect(page2.locator('.dropzone-main')).toHaveText(download.suggestedFilename());
    await expect(page2.getByRole('textbox', { name: /Or paste IMDb/ })).toHaveValue('');
    await page2.getByRole('button', { name: 'Restore backup' }).click();
    await waitForCard(page2);

    await page2.getByRole('button', { name: 'Library', exact: true }).click();
    await page2.getByRole('tab', { name: /^Films/ }).click();
    await page2.getByLabel('Search films').fill('Network');
    await filmRow(page2, 'Network').click();
    const dialog = page2.getByRole('dialog', { name: /Network/ });
    await expect(dialog.getByText('Sidney Lumet')).toBeVisible();
    await expect(dialog.getByRole('definition').filter({ hasText: '2h 1m' })).toBeVisible();
    await context.close();
  });
});
