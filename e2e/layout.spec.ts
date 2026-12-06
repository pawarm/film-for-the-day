import type { Page } from '@playwright/test';
import {
  addLocalDays,
  seenButton,
  dateButton,
  importSparseList,
  listButton,
  localIso,
  openCard,
  openYourList,
  SAMPLE,
  SPARSE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

/** The bottom bar stays inside the window, and its controls do not sit on each other. */
async function expectDayBarFits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const fit = await page.evaluate(() => {
    const rect = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const boxes = {
      prev: rect('.day-arrow-prev'),
      seen: rect('.card-actions'),
      toggle: rect('.day-nav-toggle'),
      next: rect('.day-arrow-next'),
    };
    const vw = document.documentElement.clientWidth;
    const overflow = document.documentElement.scrollWidth - vw;
    const hits: string[] = [];
    const pairs: Array<[keyof typeof boxes, keyof typeof boxes]> = [
      ['prev', 'seen'],
      ['prev', 'toggle'],
      ['seen', 'toggle'],
      ['seen', 'next'],
      ['toggle', 'next'],
    ];
    for (const [a, b] of pairs) {
      const A = boxes[a];
      const B = boxes[b];
      if (!A || !B) continue;
      const x = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
      const y = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      if (x > 1 && y > 1) hits.push(`${a}/${b}`);
    }
    const off = Object.entries(boxes)
      .filter(
        (entry): entry is [string, { x: number; y: number; w: number; h: number }] =>
          entry[1] !== null
      )
      .filter(([, box]) => box.x < -1 || box.x + box.w > vw + 1)
      .map(([name]) => name);
    return { overflow, hits, off };
  });
  expect(fit.overflow).toBeLessThanOrEqual(1);
  expect(fit.hits).toEqual([]);
  expect(fit.off).toEqual([]);
}

test.describe('Layout', () => {
  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test('X02 phone width keeps one top-bar line', async ({ page }) => {
      await openCard(page);
      await expect(listButton(page)).toHaveAccessibleName('Library');
      await expect(listButton(page)).toBeVisible();
      await expect(dateButton(page)).toBeVisible();

      const date = await dateButton(page).boundingBox();
      const appearance = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
      expect(date).toBeTruthy();
      expect(appearance).toBeTruthy();
      expect(Math.abs(date!.y - appearance!.y)).toBeLessThan(10);
    });

    test('library tabs and sort buttons have full touch targets', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await openCard(page);
      await listButton(page).click();
      const controls = page.locator('.view-tabs button, .title-sort button');
      await expect(controls).toHaveCount(5);
      for (const control of await controls.all()) {
        const box = await control.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
    });

    test('X03 an empty day keeps its message inside the phone', async ({ page }) => {
      await openCard(page);
      await importSparseList(page);
      await openCard(page, `?date=${SPARSE.emptyDate}`);
      await expect(page.getByRole('button', { name: /^See the pick for/ })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
    });

    test('X05 the date is weekday, day and month, and the week strip stays off', async ({
      page,
    }) => {
      await page.goto('/');
      await waitForCard(page);
      const [year, month, day] = localIso().split('-').map(Number);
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
      const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const weekday = weekdays[new Date(year, month - 1, day).getDay()];
      await expect(page.locator('.date-label-compact')).toHaveText(
        `${weekday} ${day} ${months[month - 1]}`
      );
      await expect(page.locator('.date-label-full')).toBeHidden();
      await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);

      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      await expect(page.locator('.date-relative')).toBeVisible();
      await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);
    });

    test('X06 day arrows sit at the page edges, and details names itself', async ({ page }) => {
      await openCard(page);
      const nav = page.locator('.day-nav');
      const prev = page.getByRole('button', { name: 'Previous day' });
      const next = page.getByRole('button', { name: 'Next day' });
      const label = page.locator('.day-nav-toggle-label');
      const icon = page.locator('.day-nav-toggle-icon');
      const navBox = await nav.boundingBox();
      const prevBox = await prev.boundingBox();
      const nextBox = await next.boundingBox();
      expect(navBox).toBeTruthy();
      expect(prevBox).toBeTruthy();
      expect(nextBox).toBeTruthy();
      expect(prevBox!.x).toBeLessThan(navBox!.x + 16);
      expect(nextBox!.x + nextBox!.width).toBeGreaterThan(navBox!.x + navBox!.width - 16);
      await expect(label).toBeVisible();
      await expect(label).toHaveText('Hide details');
      await expect(icon).toBeVisible();
      const labelBox = await label.boundingBox();
      const iconBox = await icon.boundingBox();
      expect(labelBox).toBeTruthy();
      expect(iconBox).toBeTruthy();
      expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(iconBox!.x + 1);
      await expectDayBarFits(page);
    });

    test('a very narrow phone fits the screening actions and details control', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      const details = page.getByRole('button', { name: 'Hide details' });
      await expect(details).toBeVisible();
      await expect(seenButton(page)).toBeVisible();
      await expect(page.locator('.day-nav-toggle-icon')).toBeVisible();
      await expectDayBarFits(page);
    });

    test('month arrows and the home country have a 44px tap and a small glyph', async ({
      page,
    }) => {
      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      await dateButton(page).click();
      const rem = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).fontSize)
      );
      const measure = async (locator: ReturnType<Page['locator']>) =>
        locator.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const glyph = range.getBoundingClientRect();
          return {
            w: box.width,
            h: box.height,
            gw: glyph.width,
            gh: glyph.height,
            font: getComputedStyle(el).fontSize,
          };
        });
      const today = await measure(
        page
          .getByRole('dialog', { name: 'Choose a date' })
          .getByRole('button', { name: 'Today', exact: true })
      );
      for (const name of ['Previous month', 'Next month']) {
        const arrow = await measure(page.getByRole('button', { name }));
        expect(arrow.w / rem).toBeCloseTo(2.75, 1);
        expect(arrow.h / rem).toBeCloseTo(2.75, 1);
        expect(arrow.font).toBe(today.font);
        expect(arrow.gw).toBeLessThan(20);
        expect(arrow.gh).toBeLessThan(20);
      }
      const home = await measure(page.getByRole('button', { name: /^Home country/ }));
      const theme = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
      expect(home.w / rem).toBeCloseTo(2.75, 1);
      expect(home.h / rem).toBeCloseTo(2.75, 1);
      expect(home.font).toBe(today.font);
      expect(home.gw).toBeLessThan(home.w - 8);
      expect(home.gh).toBeLessThan(home.h - 8);
      expect(theme).toBeTruthy();
      expect(theme!.width / rem).toBeCloseTo(2.25, 1);
      expect(theme!.height / rem).toBeCloseTo(2.25, 1);
    });

    test('the calendar stays inside a narrow phone', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      await dateButton(page).click();
      const menu = await page.locator('.date-menu').boundingBox();
      expect(menu).toBeTruthy();
      expect(menu!.x).toBeGreaterThanOrEqual(-1);
      expect(menu!.x + menu!.width).toBeLessThanOrEqual(321);
      const rem = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).fontSize)
      );
      expect(menu!.width).toBeGreaterThan(17.5 * rem);
    });

    test('rename puts Save and Cancel together under the name', async ({ page }) => {
      await openCard(page);
      await importSparseList(page);
      await openYourList(page);
      await page.getByRole('button', { name: 'Rename' }).click();
      const input = page.getByRole('textbox', { name: 'List name' });
      const save = page.getByRole('button', { name: 'Save' });
      const cancel = page.getByRole('button', { name: 'Cancel' });
      const inputBox = await input.boundingBox();
      const saveBox = await save.boundingBox();
      const cancelBox = await cancel.boundingBox();
      expect(inputBox).toBeTruthy();
      expect(saveBox).toBeTruthy();
      expect(cancelBox).toBeTruthy();
      expect(saveBox!.y).toBeGreaterThan(inputBox!.y + inputBox!.height - 2);
      expect(Math.abs(saveBox!.y - cancelBox!.y)).toBeLessThan(4);
      expect(cancelBox!.x).toBeGreaterThan(saveBox!.x + saveBox!.width - 1);
      expect(cancelBox!.x + cancelBox!.width).toBeLessThanOrEqual(375 + 1);

      await input.fill('Friday night');
      await save.click();
      await expect(page.locator('.list-row-name')).toHaveText('Friday night');
      await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
    });

    test('today’s screening actions sit together and have full touch targets', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
      await openCard(page, '');
      const actions = page.locator('.card-actions');
      const watched = actions.getByRole('button', { name: 'Watched today' });
      await expect(watched).toBeVisible();
      await expect(actions.getByRole('button', { name: 'Seen before · skip' })).toBeVisible();
      expect((await watched.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await seenButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expectDayBarFits(page);
    });
  });

  test('the installed phone app shows the day strip away from today', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await openCard(page, '');

    const strip = page.locator('.day-strip');
    await expect(strip).toBeHidden();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page).toHaveURL(/date=2026-11-26/);
    await expect(strip).toBeVisible();
    await expect(strip).toHaveCSS('opacity', '1');
    await expect(strip.getByRole('button', { name: /26 November/ })).toHaveAttribute(
      'aria-current',
      'date'
    );
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');

    await strip.getByRole('button', { name: /, today/ }).click();
    await expect(page).not.toHaveURL(/[?&]date=/);
    await expect(strip).toBeHidden();
  });

  test.describe('narrow window', () => {
    test.use({ viewport: { width: 640, height: 800 } });

    test('details words stay beside the icon at a mid width', async ({ page }) => {
      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      await expect(page.locator('.day-nav-toggle-label')).toBeVisible();
      await expect(page.locator('.day-nav-toggle-label')).toHaveText('Hide details');
      await expect(page.locator('.day-nav-toggle-icon')).toBeVisible();
      await expectDayBarFits(page);
    });

    test('rename keeps Save and Cancel on the name row', async ({ page }) => {
      await openCard(page);
      await importSparseList(page);
      await openYourList(page);
      await page.getByRole('button', { name: 'Rename' }).click();
      const inputBox = await page.getByRole('textbox', { name: 'List name' }).boundingBox();
      const saveBox = await page.getByRole('button', { name: 'Save' }).boundingBox();
      const cancelBox = await page.getByRole('button', { name: 'Cancel' }).boundingBox();
      expect(inputBox).toBeTruthy();
      expect(saveBox).toBeTruthy();
      expect(cancelBox).toBeTruthy();
      const overlap = (a: { y: number; height: number }, b: { y: number; height: number }) =>
        Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(overlap(inputBox!, saveBox!)).toBeGreaterThan(saveBox!.height / 2);
      expect(overlap(saveBox!, cancelBox!)).toBeGreaterThan(saveBox!.height / 2);
      expect(cancelBox!.x).toBeGreaterThan(saveBox!.x + saveBox!.width - 1);
    });

    test('X09 a mid width keeps one top-bar line', async ({ page }) => {
      await openCard(page, `?date=${addLocalDays(-1)}`);
      await expect(page.locator('.date-relative')).toBeVisible();
      await expect(page.locator('.date-label-full')).toBeVisible();

      const date = await dateButton(page).boundingBox();
      const appearance = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
      expect(date).toBeTruthy();
      expect(appearance).toBeTruthy();
      expect(Math.abs(date!.y - appearance!.y)).toBeLessThan(10);
      await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    });
  });

  test('X08 details words sit beside the icon in both states', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    const label = page.locator('.day-nav-toggle-label');
    const icon = page.locator('.day-nav-toggle-icon');
    await expect(seenButton(page)).toBeVisible();
    await expect(label).toBeVisible();
    await expect(label).toHaveText('Hide details');
    await expect(icon).toBeVisible();
    const labelBox = await label.boundingBox();
    const iconBox = await icon.boundingBox();
    expect(labelBox).toBeTruthy();
    expect(iconBox).toBeTruthy();
    expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(iconBox!.x + 1);
    expect(iconBox!.x - (labelBox!.x + labelBox!.width)).toBeLessThan(16);
    await expectDayBarFits(page);

    await page.getByRole('button', { name: 'Hide details' }).click();
    await expect(label).toHaveText('Show details');
    await expect(label).toBeVisible();
    await expect(icon).toBeVisible();
    await expectDayBarFits(page);
  });

  test('X01 credits sit above the links', async ({ page }) => {
    await openCard(page);
    const meta = await page.locator('.card-meta').boundingBox();
    const links = await page.locator('.card-links').boundingBox();
    expect(meta).toBeTruthy();
    expect(links).toBeTruthy();
    expect(meta!.y + meta!.height).toBeLessThanOrEqual(links!.y + 1);
  });

  test('X04 the home menu covers the active day strip', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    await page.getByRole('button', { name: /^Home country/ }).click();
    const strip = await page.locator('.day-strip').boundingBox();
    const trigger = await page.getByRole('button', { name: /^Home country/ }).boundingBox();
    const menu = await page.locator('.home-switch .home-menu').boundingBox();
    expect(strip).toBeTruthy();
    expect(trigger).toBeTruthy();
    expect(menu).toBeTruthy();
    // Opens under the country button and covers the row of days.
    expect(menu!.y).toBeGreaterThan(trigger!.y + trigger!.height - 8);
    expect(menu!.y).toBeLessThan(trigger!.y + trigger!.height + 12);
    expect(menu!.y).toBeLessThan(strip!.y + strip!.height / 2);
    expect(menu!.y + menu!.height).toBeGreaterThan(strip!.y + strip!.height - 2);
    expect(Math.abs(menu!.x + menu!.width - (trigger!.x + trigger!.width))).toBeLessThan(2);
  });

  test('the calendar stays over the day strip and is larger than 17.5rem', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    await dateButton(page).click();
    const strip = await page.locator('.day-strip').boundingBox();
    const menu = await page.locator('.date-menu').boundingBox();
    const day = await page.locator('.date-day').first().boundingBox();
    expect(strip).toBeTruthy();
    expect(menu).toBeTruthy();
    expect(day).toBeTruthy();
    expect(menu!.y).toBeLessThan(strip!.y);
    expect(menu!.y + menu!.height).toBeGreaterThan(strip!.y + strip!.height);
    const rem = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).fontSize)
    );
    expect(menu!.width).toBeGreaterThan(17.5 * rem);
    expect(menu!.width).toBeLessThanOrEqual(21.5 * rem + 1);
    expect(day!.width).toBeGreaterThan(40);
    expect(day!.height).toBeGreaterThan(40);
    const dot = await page
      .locator('.date-dot')
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el);
        return { w: style.width, h: style.height };
      });
    expect(dot).toEqual({ w: '3px', h: '3px' });
  });
});
