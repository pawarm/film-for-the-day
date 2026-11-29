import path from 'node:path';
import { expect, type Page } from '@playwright/test';

/** Bundled sample list, as of the 52-film `lists/sample`. */
export const SAMPLE = {
  fingerprint: '1h7uoco',
  networkDate: '2026-11-27',
  emptyDate: '2026-12-02',
  stAndrew: '2026-11-29',
  /** Grinch, Wonderful Life, and Elf all have a primary Christmas reason. */
  christmasEve: '2026-12-24',
  /** Two director dates on the same day: two primary facts on the card. */
  extrasDate: '2026-11-04',
  thanksgiving: '2026-11-26',
  network: { id: 'tt0074958', title: 'Network' },
} as const;

export const DATES_JSON = path.join(process.cwd(), 'lists/sample/dates.json');

export function listButton(page: Page) {
  return page.getByTitle('Films, your list and settings');
}

export function dateButton(page: Page) {
  return page.getByRole('button', { name: /^Choose a date/ });
}

export function filmRow(page: Page, title: string) {
  return page.locator('.title-row').filter({ hasText: title });
}

export function alsoButton(page: Page) {
  return page.getByRole('button', { name: /^Also,/ });
}

export async function waitForCard(page: Page) {
  const card = page.locator('main.card');
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute('aria-busy', 'true');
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

export async function importSampleList(page: Page, name = 'Friday night') {
  await openList(page);
  const yours = page.getByRole('tab', { name: /Add yours|Your list/ });
  await yours.click();
  await page.locator('input[type=file]').setInputFiles(DATES_JSON);
  await expect(page.locator('.dropzone-main')).toHaveText('dates.json');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByRole('button', { name: 'Build list' }).click();
  await waitForCard(page);
}

/** Local calendar day as YYYY-MM-DD, matching `todayCalDate()`. */
export function localIso(from = new Date()): string {
  const y = from.getFullYear();
  const m = String(from.getMonth() + 1).padStart(2, '0');
  const d = String(from.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addLocalDays(delta: number, from = new Date()): string {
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
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const mon0 = (jsDay + 6) % 7;
  return `${weekdays[mon0]} ${day} ${months[month - 1]} ${year}`;
}
