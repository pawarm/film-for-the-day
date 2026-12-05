import {
  alsoButton,
  dateButton,
  expectAddressDate,
  importSparseList,
  openCard,
  SAMPLE,
  SPARSE,
  shortDateLabel,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Card', () => {
  test('C01 C03 Network on 27 Nov with IMDb and Letterboxd', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText(/premiered in the US/i);
    await expect(page.locator('.card-reason')).toContainText(/50 years/);
    await expect(page.locator('.card-meta')).toContainText('1976');
    await expect(page.locator('.card-meta')).toContainText('Sidney Lumet');

    const imdb = page.getByRole('link', { name: /IMDb/ });
    const letterboxd = page.getByRole('link', { name: /Letterboxd/ });
    await expect(imdb).toHaveAttribute('href', `https://www.imdb.com/title/${SAMPLE.network.id}/`);
    await expect(letterboxd).toHaveAttribute('href', `https://letterboxd.com/imdb/${SAMPLE.network.id}/`);
    await expect(imdb).toHaveAttribute('target', '_blank');
    await expect(letterboxd).toHaveAttribute('rel', 'noreferrer');
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  });

  test('C04 Filmweb is only on the card for a Polish home', async ({ page }) => {
    await openCard(page);
    const filmweb = page.getByRole('link', { name: /Filmweb/ });
    await expect(filmweb).toHaveAttribute('href', /filmweb\.pl/);
    await page.getByRole('button', { name: /^Home country/ }).click();
    await page.getByRole('option', { name: 'United States' }).click();
    await expect(page.getByRole('link', { name: /Filmweb/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
  });

  test('C05 an extra fact can become the main line', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.extrasDate}`);
    const extra = page.locator('.card-reason-extra').first();
    await expect(extra).toBeVisible();
    const text = ((await extra.textContent()) ?? '').replace(/\s+/g, ' ').trim();
    expect(text).not.toBe('');
    await extra.click();
    await expect(page.locator('.card-reason')).toHaveText(text);
  });

  test('C06 C07 hide details leaves a clean card, show restores it', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Hide details' }).click();
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(page.locator('.card-reason')).toBeVisible();
    await expect(page.locator('.card-meta')).toContainText('1976');
    await expect(page.getByRole('link', { name: /IMDb/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Letterboxd/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
    await expect(page.locator('.card-reason-extra')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Show details' })).toBeVisible();

    await page.getByRole('button', { name: 'Show details' }).click();
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hide details' })).toBeVisible();
  });

  test('C08 hide details persists', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Hide details' }).click();
    await expect(page.getByRole('button', { name: 'Show details' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('fftd.showExtras'))).toBe('no');
    await page.reload();
    await waitForCard(page);
    await expect(page.getByRole('button', { name: 'Show details' })).toBeVisible();
    await expect(page.getByRole('link', { name: /IMDb/ })).toHaveCount(0);
  });

  test('C09 Also names the next film and brings it forward', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    const also = alsoButton(page);
    await expect(also).toBeVisible();
    const nextTitle = (await also.locator('.day-nav-another-title').textContent())?.trim();
    expect(nextTitle).toBeTruthy();
    await also.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(nextTitle!);
    await expect(page).toHaveTitle(`${nextTitle} — Film for the Day`);
    await expect(page).toHaveURL(/film=tt\d+/);
    await expect(alsoButton(page).locator('.day-nav-another-title')).not.toHaveText(nextTitle!);
  });

  test('C10 Also rotates the top three Christmas Eve films', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    const heading = page.getByRole('heading', { level: 1 });
    const seen = new Set<string>();
    seen.add(((await heading.textContent()) ?? '').trim());
    for (let i = 0; i < 4; i++) {
      const also = alsoButton(page);
      if (!(await also.isVisible())) break;
      const nextTitle = (await also.locator('.day-nav-another-title').textContent())?.trim();
      await also.click();
      await expect(heading).toHaveText(nextTitle!);
      seen.add(nextTitle!);
    }
    expect(seen.size).toBe(3);
    expect([...seen]).toEqual(
      expect.arrayContaining([
        'How the Grinch Stole Christmas',
        "It's a Wonderful Life",
        'Elf',
      ])
    );
  });

  test('C11 C12 empty day names the closest film and jumps to it', async ({ page }) => {
    await openCard(page);
    await importSparseList(page);
    await openCard(page, `?date=${SPARSE.emptyDate}`);
    await expect(page.getByRole('heading', { name: 'No match for 2 December.' })).toBeVisible();
    await expect(page).toHaveTitle('Film for the Day');
    await expect(page.getByRole('button', { name: 'Hide details' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();

    await page.getByRole('button', { name: `${SPARSE.neighbor.title}, the day before.` }).click();
    await waitForCard(page);
    await expectAddressDate(page, SPARSE.neighborDate);
    await expect(dateButton(page)).toContainText(shortDateLabel(SPARSE.neighborDate));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
  });

  test('an empty day never names a later film', async ({ page }) => {
    await openCard(page);
    await importSparseList(page);

    for (const date of ['2026-11-26', '2026-11-25']) {
      await openCard(page, `?date=${date}`);
      const card = page.getByRole('main');
      await expect(card.getByRole('heading', { name: /^No match for/ })).toBeVisible();
      await expect(card.locator('.card-reason')).toHaveCount(0);
    }
  });

  const themedDays: Array<{ date: string; film: string | RegExp; id: string }> = [
    { date: SAMPLE.christmasEve, film: "It's a Wonderful Life", id: 'tt0038650' },
    { date: '2026-10-31', film: 'The Batman', id: 'tt1877830' },
    { date: '2026-05-04', film: /Star Wars/, id: 'tt0076759' },
    { date: '2026-02-02', film: 'Groundhog Day', id: 'tt0107048' },
    { date: '2026-03-14', film: 'Pi', id: 'tt0138704' },
    { date: '2026-11-11', film: '1917', id: 'tt8579674' },
    { date: SAMPLE.thanksgiving, film: 'Prisoners', id: 'tt1392214' },
  ];

  for (const { date, film, id } of themedDays) {
    test(`C13 themed day ${date} names ${typeof film === 'string' ? film : film.source}`, async ({
      page,
    }) => {
      await openCard(page, `?date=${date}&film=${id}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(film);
    });
  }
});
