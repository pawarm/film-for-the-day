import {
  importSparseList,
  localIso,
  openCard,
  openYourList,
  SAMPLE,
  SPARSE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Share and URL', () => {
  test('U01 the ordinary archive address identifies the date', async ({ page }) => {
    await openCard(page);
    expect(new URL(page.url()).search).toBe(`?date=${SAMPLE.networkDate}`);
  });

  test('U02 Copy film link includes the title and opens the film directly', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Copy film link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(Object.fromEntries(new URL(clipboard).searchParams)).toMatchObject({
      d: SAMPLE.networkDate,
      home: 'pl',
      film: SAMPLE.network.id,
      title: SAMPLE.network.title,
      year: '1976',
    });
    await page.goto(clipboard);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();

    await page.clock.setFixedTime(new Date(2027, 11, 1, 12));
    await page.goto(clipboard);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText('50 years');
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled();
    await page.reload();
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await page.getByRole('button', { name: /Back to today/ }).click();
    await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
  });

  test('an old shared personal film keeps its name and destination without a local list', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(2027, 11, 1, 12));
    await page.goto('/?d=2026-11-27&home=pl&film=tt0000001&title=Shared+title&year=1890');
    await expect(page.getByRole('heading', { name: 'Shared title' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'IMDb' })).toHaveAttribute(
      'href',
      'https://www.imdb.com/title/tt0000001/'
    );
    await expect(page.locator('.card-premise')).toHaveCount(0);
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
    await page.getByRole('button', { name: 'Copy film link' }).click();
    await expect(page.getByRole('status')).toHaveText("Couldn't copy");
    await expect(page.getByRole('button', { name: 'Copy film link' })).toBeVisible();
  });

  test('U04 a link to another film of the day leads with it', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}&v=legacy&film=tt0319343`);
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
    expect(new URL(page.url()).search).not.toMatch(/[?&]film=/);
  });

  test('U07 on today the address bar has no date, and Copy link still names the day', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForCard(page);
    await expect(page).not.toHaveURL(/[?&]date=/);
    await page.getByRole('button', { name: 'Copy film link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`d=${localIso()}`);
  });
});

test('a ticket has no spoilers and a new visitor can keep the matching reveal', async ({
  page,
  browser,
}) => {
  const now = new Date(2026, 10, 27, 12);
  await page.clock.setFixedTime(now);
  await page.goto('/');
  await page.getByRole('button', { name: 'Copy ticket link' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).search).toBe('?d=2026-11-27&home=pl');

  const receiver = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    timezoneId: 'Europe/Warsaw',
  });
  try {
    const phone = await receiver.newPage();
    await phone.clock.setFixedTime(now);
    await phone.goto(link);
    const ticket = phone.getByRole('button', { name: 'Read the clue' });
    await expect(ticket).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
    await expect(phone.getByText(SAMPLE.network.title, { exact: true })).toHaveCount(0);
    await ticket.tap();
    await expect(phone.getByRole('heading', { name: 'Why today?' })).toBeFocused();
    await expect(phone.getByRole('button', { name: 'Go to Tonight' })).toHaveCount(0);
    await phone.getByRole('button', { name: 'Reveal the film' }).tap();
    await expect(phone.getByRole('heading', { name: SAMPLE.network.title })).toBeFocused();
    await phone.getByRole('button', { name: 'Go to Tonight' }).tap();
    await expect(phone.getByRole('heading', { name: SAMPLE.network.title })).toBeFocused();
    await expect(phone.getByRole('button', { name: 'Watched' })).toBeVisible();
    await phone.reload();
    await expect(phone.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
  } finally {
    await receiver.close();
  }
});

test('a shared ticket uses the sender’s home and leaves a different Today film sealed', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 29, 12));
  await page.goto('/?d=2026-11-29&home=us');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Home country, United States' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.getByRole('heading', { name: 'Fargo' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to Tonight' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Home country, Poland' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.getByRole('heading', { name: 'Big', exact: true })).toBeVisible();
});

test('an archived ticket can still be opened without revealing Today', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
  await page.goto('/?d=2026-11-27&home=pl');
  await expect(page.getByRole('heading', { name: '27 November 2026' })).toBeVisible();
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
  await page.getByRole('button', { name: 'Go to Tonight' }).click();
  await expect(page.getByRole('heading', { name: '28 November 2026' })).toBeVisible();
});

test('a matching shared ticket counts as Today for an existing viewer', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto('/?d=2026-11-27&home=pl');
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
  await page.getByRole('button', { name: 'Go to Tonight' }).click();
  await expect(page.getByRole('button', { name: 'Watched' })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await page.reload();
  await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
});

test('a personal film can be shared by name and opened without Wikidata', async ({
  page,
  browser,
}) => {
  const now = new Date(2026, 10, 27, 12);
  const title = 'A Private Film & a Friend';
  await page.clock.setFixedTime(now);
  await page.goto('/');
  await openYourList(page);
  await page.locator('input[type=file]').setInputFiles({
    name: 'personal.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        meta: { list: 'personal', title_count: 1 },
        titles: [
          {
            id: 'tt9988000',
            title,
            year: 2001,
            dates: [{ kind: 'premiere', date: '11-27', year: 2001 }],
          },
        ],
      })
    ),
  });
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy ticket link' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Copy film link' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const receiver = await browser.newPage();
  try {
    let wikidataRequests = 0;
    await receiver.route(/wikidata\.org/, (route) => {
      wikidataRequests++;
      return route.abort();
    });
    await receiver.clock.setFixedTime(now);
    await receiver.goto(link);
    await expect(receiver.getByRole('heading', { name: title })).toBeVisible();
    await expect(receiver.locator('.card-meta > span')).toHaveText('2001');
    await expect(receiver.locator('.card-reason')).toHaveText('A film shared with you.');
    expect(wikidataRequests).toBe(0);
  } finally {
    await receiver.close();
  }
});
