import { importSparseList, listButton, openYourList, SAMPLE, seenButton, waitForCard } from './app';
import { expect, test } from './fixtures';

const revealButton = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: 'Reveal today’s film', exact: true });

async function openToday(page: import('@playwright/test').Page) {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto('/');
  await expect(revealButton(page)).toBeVisible();
}

test('first visit conceals the film until reveal, then remembers the day', async ({ page }) => {
  await openToday(page);
  await expect(page).toHaveTitle('Film for the Day');
  await expect(page.locator('h1')).toHaveText('27 November 2026');
  await expect(page.locator('body')).not.toContainText(SAMPLE.network.title);
  await expect(page.getByRole('link', { name: /IMDb/ })).toHaveCount(0);
  await expect(seenButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hide details' })).toHaveCount(0);
  await revealButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(page.locator('.card-title')).toBeFocused();
  await expect(page.locator('html')).not.toHaveAttribute('data-swap', 'reveal');
  await expect(page.locator('main.card')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('main.card')).toHaveCSS('opacity', '1');
  await expect(page).toHaveTitle(`${SAMPLE.network.title} — Film for the Day`);
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(revealButton(page)).toHaveCount(0);
});

test('an immediate reload during the animation keeps the reveal', async ({ page }) => {
  await openToday(page);
  await revealButton(page).click();
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(revealButton(page)).toHaveCount(0);
});

test('a replaced film list leaves the revealed card fixed until the film is skipped', async ({
  page,
}) => {
  await openToday(page);
  await revealButton(page).click();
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
  await seenButton(page).click();
  await expect(page.locator('.card-title')).toHaveText('Replacement film');
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText('Replacement film');
});

test('archive browsing leaves the current day ready to reveal', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto(`/?date=${SAMPLE.extrasDate}`);
  await expect(page.locator('.card-title')).toHaveText('Come and See');
  await expect(revealButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: /Back to today/ }).click();
  await expect(revealButton(page)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(SAMPLE.network.title);
});

test('a link to today’s film opens it directly and counts as revealed', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await page.goto(`/?date=${SAMPLE.networkDate}&v=${SAMPLE.fingerprint}&film=${SAMPLE.network.id}`);
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(revealButton(page)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('fftd.revealedDay')))
    .toBe(SAMPLE.networkDate);
  await page.reload();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await expect(revealButton(page)).toHaveCount(0);
});

test('seen actions and returning from the library keep the day open', async ({ page }) => {
  await openToday(page);
  await revealButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await seenButton(page).click();
  await expect(page.locator('.card-title')).not.toHaveText(SAMPLE.network.title);
  const next = await page.locator('.card-title').innerText();
  await expect(revealButton(page)).toHaveCount(0);
  await listButton(page).click();
  await listButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(next);
  await expect(revealButton(page)).toHaveCount(0);
});

test('a new local day presents a fresh reveal in the open daily view', async ({ page }) => {
  await openToday(page);
  await revealButton(page).click();
  await expect(page.locator('.card-title')).toHaveText(SAMPLE.network.title);
  await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('h1')).toHaveText('28 November 2026');
  await expect(revealButton(page)).toBeVisible();
  await expect(page).toHaveTitle('Film for the Day');
  await revealButton(page).click();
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
  await expect(revealButton(page)).toBeVisible();
});

test('reduced motion supports keyboard reveal and focuses the film', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openToday(page);
  await revealButton(page).focus();
  await page.keyboard.press('Enter');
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
  await expect(revealButton(page)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Include the Film for the Day collection', exact: true })
    .click();
  await expect(revealButton(page)).toBeFocused();
  await expect(page).toHaveTitle('Film for the Day');
  await revealButton(page).click();
  await expect(page.locator('.card-source')).toContainText('From Film for the Day collection');
});
