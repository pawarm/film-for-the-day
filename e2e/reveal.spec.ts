import {
  importSparseList,
  listButton,
  openYourList,
  SAMPLE,
  watchedButton,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

const ticketButton = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: 'Read the clue', exact: true });

const skipButton = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: 'Just show me', exact: true });

const turnButton = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: 'Reveal the film', exact: true });

async function openToday(page: import('@playwright/test').Page) {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto('/');
  await expect(ticketButton(page)).toBeVisible();
}

test('first visit conceals the film until reveal, then remembers the day', async ({ page }) => {
  await openToday(page);
  await expect(page).toHaveTitle('Film for the Day');
  await expect(page.locator('h1')).toHaveText('27 November 2026');
  await expect(page.locator('body')).not.toContainText(SAMPLE.network.title);
  await expect(page.getByRole('link', { name: /IMDb/ })).toHaveCount(0);
  await expect(watchedButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Card extras' })).toHaveCount(0);
  await ticketButton(page).click();
  const clue = page.getByRole('heading', { name: 'Why today?' });
  await expect(clue).toBeFocused();
  // The clue gives the reason and the year and director, but never the title.
  await expect(clue).toHaveAccessibleDescription(
    /^Opened across the US 50 years ago today\.\s*1976 · Sidney Lumet$/
  );
  await expect(skipButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy ticket link' })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(SAMPLE.network.title);
  await expect(page).toHaveTitle('Film for the Day');
  expect(await page.evaluate(() => localStorage.getItem('fftd.openedFilm'))).toBeNull();
  await turnButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(page.locator('.card-title')).toBeFocused();
  await expect(page.locator('html')).not.toHaveAttribute('data-swap', 'reveal');
  await expect(page.locator('main.card')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('main.card')).toHaveCSS('opacity', '1');
  await expect(page).toHaveTitle(`${SAMPLE.network.title} — Film for the Day`);
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(ticketButton(page)).toHaveCount(0);
});

test('the ticket keeps its paper dimensions and anchor throughout the reveal', async ({ page }) => {
  await openToday(page);
  const ticket = page.locator('.admission-ticket');
  const paper = () =>
    ticket.evaluate((el: HTMLElement) => [
      el.offsetLeft,
      el.offsetTop,
      el.offsetWidth,
      el.offsetHeight,
    ]);
  const start = await paper();
  await expect(ticket.locator('.ticket-stub')).toBeVisible();
  await ticket.click();
  await expect(turnButton(page)).toBeVisible();
  expect(await paper()).toEqual(start);
  await turnButton(page).click();
  await expect(ticket).toContainText('Admitted');
  expect(await paper()).toEqual(start);
  await expect(ticket.locator('.ticket-stub')).toHaveCount(0);
});

test('Settings seals the same daily title again across a reload', async ({ page }) => {
  await openToday(page);
  await skipButton(page).click();
  await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
  await page.getByRole('button', { name: 'Reset title reveal' }).click();
  await expect(ticketButton(page)).toBeFocused();
  await expect(page.getByRole('main')).not.toContainText(SAMPLE.network.title);
  await expect(page.getByRole('navigation', { name: 'Day' }).getByRole('timer')).toBeVisible();

  await page.reload();
  await expect(ticketButton(page)).toBeVisible();
  await skipButton(page).click();
  await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
});

test('an immediate reload during the animation keeps the reveal', async ({ page }) => {
  await openToday(page);
  await skipButton(page).click();
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(ticketButton(page)).toHaveCount(0);
});

test('a replaced film list leaves the revealed card fixed until the film is skipped', async ({
  page,
}) => {
  await openToday(page);
  await skipButton(page).click();
  const reason = await page.locator('.card-reason').innerText();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('fftd.firstVisit')))
    .toBe(SAMPLE.networkDate);

  await openYourList(page);
  await page.locator('input[type=file]').setInputFiles({
    name: 'replacement.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        meta: { list: 'replacement', title_count: 1 },
        titles: [
          {
            id: 'tt9999900',
            title: 'Replacement film',
            dates: [{ kind: 'premiere', date: '11-27', year: 2001 }],
          },
        ],
      })
    ),
  });
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await waitForCard(page);
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(page.locator('.card-reason')).toHaveText(reason);
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.locator('.card-title')).toHaveText('Replacement film');
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText('Replacement film');
});

test('archive browsing leaves the current day ready to reveal', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto(`/?date=${SAMPLE.extrasDate}`);
  await expect(page.locator('.card-title')).toHaveText('Come and See');
  await expect(ticketButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: /Back to today/ }).click();
  await expect(ticketButton(page)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(SAMPLE.network.title);
});

test('a link to today’s film opens it directly and counts as revealed', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto(`/?date=${SAMPLE.networkDate}&v=legacy&film=${SAMPLE.network.id}`);
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(ticketButton(page)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('fftd.revealedDay')))
    .toBe(SAMPLE.networkDate);
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(ticketButton(page)).toHaveCount(0);
});

test('hiding a pick and returning from the library keep the day open', async ({ page }) => {
  await openToday(page);
  await skipButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.locator('.card-title')).not.toHaveText(SAMPLE.network.title);
  const next = await page.locator('.card-title').innerText();
  await expect(ticketButton(page)).toHaveCount(0);
  await listButton(page).click();
  await listButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(next);
  await expect(ticketButton(page)).toHaveCount(0);
});

test('a new local day presents a fresh reveal in the open daily view', async ({ page }) => {
  await openToday(page);
  await skipButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('h1')).toHaveText('28 November 2026');
  await expect(ticketButton(page)).toBeVisible();
  await expect(page).toHaveTitle('Film for the Day');
  await skipButton(page).click();
  await expect(page.locator('.card-title')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('fftd.revealedDay')))
    .toBe('2026-11-28');
});

test('a local day change keeps an archive date pinned', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto(`/?date=${SAMPLE.extrasDate}`);
  await expect(page.locator('.card-title')).toHaveText('Come and See');
  await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.card-title')).toHaveText('Come and See');
  await page.getByRole('button', { name: /Back to today/ }).click();
  await expect(page.locator('h1')).toHaveText('28 November 2026');
  await expect(ticketButton(page)).toBeVisible();
});

test('reduced motion supports keyboard reveal and focuses the film', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openToday(page);
  await ticketButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Why today?' })).toBeFocused();
  await expect(page.locator('.ticket-stub')).toHaveCSS('transition-duration', '0s');
  await page.keyboard.press('Tab');
  await expect(turnButton(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(page.locator('.card-title')).toBeFocused();
  await expect(page.locator('html')).not.toHaveAttribute('data-swap', 'reveal');
  await expect(page.locator('main.card')).toHaveCSS('animation-name', 'none');
});

test('a day without an available personal recommendation opens the empty state', async ({
  page,
}) => {
  await openToday(page);
  await importSparseList(page);
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.card-title')).toHaveText('No match today.');
  await expect(ticketButton(page)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Include the Film for the Day collection', exact: true })
    .click();
  await expect(ticketButton(page)).toBeFocused();
  await expect(page).toHaveTitle('Film for the Day');
  await skipButton(page).click();
  await expect(page.locator('.card-source')).toContainText('From the Film for the Day collection');
});

test('the countdown reaches midnight and a clue does not carry into the next day', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 10, 27, 23, 59, 56) });
  await page.clock.pauseAt(new Date(2026, 10, 27, 23, 59, 57));
  await page.goto('/');
  const countdown = page.getByRole('timer', { name: 'Next ticket in' });
  await expect(countdown).toHaveText('00:00:03');
  await ticketButton(page).click();
  await expect(turnButton(page)).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(ticketButton(page)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('28 November 2026');
  await expect(countdown).toHaveText('24:00:00');
});

test.describe('phone ticket', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

  test('both taps fit on a narrow phone and the film has a trailer link', async ({ page }) => {
    await openToday(page);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await fits()).toBe(true);
    await ticketButton(page).tap();
    await expect(page.getByRole('heading', { name: 'Why today?' })).toBeFocused();
    expect(await fits()).toBe(true);
    await turnButton(page).tap();
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Day' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: SAMPLE.network.title, exact: true }).tap();
    const trailer = page.getByRole('dialog').getByRole('link', { name: /Find trailer/ });
    await expect(trailer).toHaveAttribute(
      'href',
      'https://www.youtube.com/results?search_query=Network%201976%20official%20trailer'
    );
  });
});
