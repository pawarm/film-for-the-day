import { watchedButton, importSparseList, openCard, SAMPLE, SPARSE, markWatched } from './app';
import { expect, test } from './fixtures';

test.describe('Card', () => {
  test('C01 C03 Network on 27 Nov with IMDb and Letterboxd', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText(/opened across the US/i);
    await expect(page.locator('.card-reason')).toContainText(/50 years/);
    await expect(page.locator('.card-meta')).toContainText('1976');
    await expect(page.locator('.card-meta')).toContainText('Sidney Lumet');
    await expect(page.locator('.card-meta')).toContainText('2h 1m');
    await expect(page.locator('.card-premise')).toContainText('anchorman');

    const imdb = page.getByRole('link', { name: /IMDb/ });
    const letterboxd = page.getByRole('link', { name: /Letterboxd/ });
    await expect(imdb).toHaveAttribute('href', `https://www.imdb.com/title/${SAMPLE.network.id}/`);
    await expect(letterboxd).toHaveAttribute(
      'href',
      `https://letterboxd.com/imdb/${SAMPLE.network.id}/`
    );
    await expect(imdb).toHaveAttribute('target', '_blank');
    await expect(imdb.locator('img.service-logo')).toBeVisible();
    await expect(letterboxd).toHaveAttribute('rel', 'noreferrer');
    await expect(page.getByRole('button', { name: 'Copy film link' })).toBeVisible();
  });

  test('C04 Filmweb is only on the card for a Polish home', async ({ page }) => {
    await openCard(page);
    const filmweb = page.getByRole('link', { name: /Filmweb/ });
    await expect(filmweb).toHaveAttribute('href', /filmweb\.pl/);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: /^Home country/ }).click();
    await page.getByRole('option', { name: 'United States' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('link', { name: /Filmweb/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
  });

  test('C05 secondary facts are readable without adding controls', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.extrasDate}`);
    await expect(page.locator('p.card-reason-extra').first()).toBeVisible();
    await expect(page.locator('button.card-reason-extra')).toHaveCount(0);
  });

  test('a previously saved compact preference leaves the card links visible', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fftd.showExtras', 'no'));
    await openCard(page);
    await expect(page.getByRole('link', { name: 'IMDb' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Letterboxd' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy film link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Card extras' })).toHaveCount(0);
  });

  test('the next film appears only after marking the recommendation as seen', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    const heading = page.getByRole('heading', { level: 1 });
    const first = await heading.innerText();
    await expect(page.getByRole('button', { name: /^Also,/ })).toHaveCount(0);
    await markWatched(page);
    await expect(heading).not.toHaveText(first);
    await expect(page).toHaveURL(/date=2026-12-24/);
    await expect(page.getByRole('button', { name: /^Undo marking/ })).toBeVisible();
    await page.getByRole('button', { name: /^Undo marking/ }).click();
    await expect(heading).toHaveText(first);
  });

  test('an empty personal-list day offers the default collection', async ({ page }) => {
    await openCard(page);
    await importSparseList(page);
    await openCard(page, `?date=${SPARSE.emptyDate}`);
    await expect(page.getByRole('heading', { name: 'No match for 2 December.' })).toBeVisible();
    await expect(watchedButton(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'See the pick for 1 December' }).click();
    await expect(page.locator('h1')).toHaveText(SPARSE.neighbor.title);
  });

  test('an empty day never names a later film', async ({ page }) => {
    await openCard(page);
    await importSparseList(page);

    for (const date of ['2026-11-26', '2026-11-25']) {
      await openCard(page, `?date=${date}`);
      const card = page.getByRole('main');
      await expect(card.getByRole('heading', { name: /^No match for/ })).toBeVisible();
      await expect(card.getByRole('button', { name: /^See the pick for/ })).toBeVisible();
    }
  });

  // The schedule's own picks, not a shared link: a `film=` query would pin the film.
  // `hides` counts the picks ahead of the themed film on that day.
  const themedDays: Array<{ date: string; film: string | RegExp; hides?: number }> = [
    { date: SAMPLE.christmasEve, film: 'How the Grinch Stole Christmas' },
    { date: SAMPLE.christmasEve, film: "It's a Wonderful Life", hides: 1 },
    { date: '2026-10-31', film: 'The Batman' },
    { date: '2026-05-04', film: /Star Wars/ },
    { date: '2026-02-02', film: 'Groundhog Day' },
    { date: '2026-03-14', film: 'Pi' },
    { date: '2026-11-11', film: '1917', hides: 1 },
    { date: SAMPLE.thanksgiving, film: 'Prisoners' },
  ];

  for (const { date, film, hides = 0 } of themedDays) {
    const name = typeof film === 'string' ? film : film.source;
    test(`C13 themed day ${date} picks ${name}${hides ? ` after ${hides}` : ''}`, async ({
      page,
    }) => {
      await page.clock.setFixedTime(new Date(2027, 0, 1, 12));
      await openCard(page, `?date=${date}`);
      const heading = page.getByRole('heading', { level: 1 });
      for (let i = 0; i < hides; i++) {
        const shown = await heading.innerText();
        await page.getByRole('button', { name: 'Hide', exact: true }).click();
        await expect(heading).not.toHaveText(shown);
      }
      await expect(heading).toContainText(film);
    });
  }
});
