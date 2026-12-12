import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { DatesDataset } from '../src/engine/types';

export const TEST_TODAY = new Date(2027, 1, 20, 12);
export const DATES_JSON = path.join(process.cwd(), 'lists/collection/dates.json');
// Vite serves JSON in development and a JavaScript chunk in the preview.
export const COLLECTION_DATES_URL =
  /\/(?:lists\/collection\/dates\.json|assets\/dates-[^/]+\.js)(?:\?.*)?$/;
const collectionDates: DatesDataset = JSON.parse(readFileSync(DATES_JSON, 'utf8'));

/** Stable fixture dates and the current collection's membership. */
export const SAMPLE = {
  filmCount: collectionDates.meta.title_count,
  firstTitle: 'The Shawshank Redemption',
  networkDate: '2026-11-27',
  stAndrew: '2026-11-29',
  christmasEve: '2026-12-24',
  /** Come and See: premiere and the director's birthday, two facts on the card. */
  extrasDate: '2026-07-09',
  thanksgiving: '2026-11-26',
  network: { id: 'tt0074958', title: 'Network' },
} as const;

/** Two-film list used when a test needs a day with no film of its own. */
export const SPARSE = {
  emptyDate: '2026-12-02',
  neighborDate: '2026-12-01',
  neighbor: { id: 'tt23289160', title: 'Godzilla Minus One' },
} as const;

export const SPARSE_DATES = path.join(process.cwd(), 'e2e/fixtures/sparse-dates.json');

export function listButton(page: Page) {
  return page.getByRole('button', { name: 'Library', exact: true });
}

export function settingsButton(page: Page) {
  return page.getByRole('button', { name: 'Settings', exact: true });
}

export function dateButton(page: Page) {
  return page.getByRole('button', { name: /^Choose a date/ });
}

export function filmRow(page: Page, title: string) {
  return page.locator('.title-row').filter({ hasText: title });
}

export function watchedButton(page: Page) {
  return page.getByRole('button', { name: 'Watched', exact: true });
}

export async function markWatched(page: Page) {
  await watchedButton(page).click();
}

export async function waitForCard(page: Page) {
  const card = page.locator('main.card');
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute('aria-busy', 'true');
  const reveal = page.getByRole('button', { name: 'Just show me', exact: true });
  if (await reveal.isVisible()) {
    await reveal.click();
    await expect(reveal).toHaveCount(0);
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

export async function openCard(page: Page, search = `?date=${SAMPLE.networkDate}`) {
  const query = search.startsWith('?') || search === '' ? search : `?${search}`;
  await page.goto(`/${query}`);
  await waitForCard(page);
}

export async function openList(page: Page) {
  const tabs = page.getByRole('tablist', { name: 'List view' });
  if (!(await tabs.isVisible())) {
    await listButton(page).click();
    await expect(tabs).toBeVisible();
  }
}

export async function openFilms(page: Page) {
  await openList(page);
  await page.getByRole('tab', { name: /^Films/ }).click();
  await expect(page.getByLabel('Search films')).toBeVisible();
}

export async function openYourList(page: Page) {
  await openList(page);
  await page.getByRole('tab', { name: /Add yours|Your list/ }).click();
}

export async function importSampleList(page: Page) {
  await openImportForm(page);
  await page.locator('input[type=file]').setInputFiles(DATES_JSON);
  await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await waitForCard(page);
}

export async function importSparseList(page: Page, includeCollection = false) {
  await openImportForm(page);
  await page.locator('input[type=file]').setInputFiles(SPARSE_DATES);
  await expect(page.locator('.dropzone-main')).toHaveText('sparse-dates.json');
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await waitForCard(page);
  if (!includeCollection) {
    await openYourList(page);
    await page.getByRole('checkbox', { name: 'Include the Film for the Day collection' }).uncheck();
    await listButton(page).click();
    await waitForCard(page);
  }
}

async function openImportForm(page: Page) {
  await openYourList(page);
  const replace = page.getByRole('button', { name: 'Replace list…' });
  if (await replace.isVisible()) await replace.click();
}

/** The address bar names the day except on today. */
export async function expectAddressDate(page: Page, iso: string) {
  if (iso === localIso()) {
    await expect(page).not.toHaveURL(/[?&]date=/);
    return;
  }
  await expect(page).toHaveURL(new RegExp(`date=${iso}`));
}

/** Local calendar day as YYYY-MM-DD, matching `todayCalDate()`. */
export function localIso(from = TEST_TODAY): string {
  const y = from.getFullYear();
  const m = String(from.getMonth() + 1).padStart(2, '0');
  const d = String(from.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addLocalDays(delta: number, from = TEST_TODAY): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + delta);
  return localIso(d);
}

/** Swipe the card by `dx` pixels (negative = next day). Needs a real TouchEvent. */
export async function swipeCard(page: Page, dx: number, dy = 0) {
  await page.locator('main.card').evaluate(
    (el, delta) => {
      const rect = el.getBoundingClientRect();
      const startX = rect.left + rect.width / 2;
      const startY = rect.top + Math.min(80, rect.height / 2);
      const makeTouch = (x: number, y: number) =>
        new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      const start = makeTouch(startX, startY);
      const end = makeTouch(startX + delta.dx, startY + delta.dy);
      el.dispatchEvent(
        new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
          touches: [start],
          targetTouches: [start],
          changedTouches: [start],
        })
      );
      el.dispatchEvent(
        new TouchEvent('touchend', {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [end],
        })
      );
    },
    { dx, dy }
  );
}

/** Top-bar date label, e.g. "Fri 27 Nov 2026". */
export function shortDateLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const mon0 = (jsDay + 6) % 7;
  return `${weekdays[mon0]} ${day} ${months[month - 1]} ${year}`;
}
