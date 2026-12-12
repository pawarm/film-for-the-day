import {
  addLocalDays,
  dateButton,
  importSparseList,
  listButton,
  openCard,
  openFilms,
  SAMPLE,
  SPARSE,
  shortDateLabel,
  swipeCard,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test.describe('Navigation', () => {
  test('N01 day arrows change the card and the query', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page).toHaveURL(/date=2026-11-28/);
    await expect(dateButton(page)).toContainText(shortDateLabel('2026-11-28'));

    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page).toHaveURL(/date=2026-11-27/);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
  });

  test('N02 arrow keys change the day on the card', async ({ page }) => {
    await openCard(page);
    await page.locator('main.card').click();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/date=2026-11-28/);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/date=2026-11-27/);
  });

  test('N03 arrow keys are ignored while typing or in the sheet', async ({ page }) => {
    await openCard(page);
    await openFilms(page);
    const search = page.getByLabel('Search films');
    await search.fill('Net');
    await search.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));

    await page.getByLabel('Search films').fill('Network');
    await page.locator('.title-row').filter({ hasText: 'Network' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test.describe('touch swipe', () => {
    test.use({ hasTouch: true });

    test('N04 a horizontal swipe of 60px changes the day', async ({ page }) => {
      await openCard(page);
      await swipeCard(page, 30);
      await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));

      await swipeCard(page, -80);
      await expect(page).toHaveURL(/date=2026-11-28/);

      await swipeCard(page, 80);
      await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));

      await swipeCard(page, -70, 80);
      await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
    });

    test('consecutive swipes each advance the date with and without motion', async ({ page }) => {
      for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        await page.emulateMedia({ reducedMotion });
        await openCard(page);
        await swipeCard(page, -80);
        await swipeCard(page, -80);
        await expect(page).toHaveURL(/date=2026-11-29/);
      }
    });

    test('today caps the day strip, calendar, keyboard, swipes and direct links', async ({
      page,
    }) => {
      await page.clock.setFixedTime(new Date(2026, 11, 3, 12));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openCard(page, '?date=2026-12-02');
      const strip = page.locator('.day-strip');
      await expect(strip.getByRole('button').last()).toHaveAccessibleName(
        'Thursday 3 December 2026, today'
      );
      await expect(strip.getByRole('button', { name: 'Friday 4 December 2026' })).toHaveCount(0);

      await dateButton(page).click();
      const future = page.getByRole('gridcell', { name: 'Friday 4 December 2026' });
      await expect(future).toBeDisabled();
      await expect(future.locator('.date-dot.is-on')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(
        page.getByRole('gridcell', { name: /^Thursday 3 December 2026, today/ })
      ).toBeFocused();
      await page.keyboard.press('Escape');

      await swipeCard(page, -80);
      await expect(dateButton(page)).toContainText(shortDateLabel('2026-12-03'));
      await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled();
      await expect(page.locator('main.card')).toHaveCSS('animation-name', 'none');
      await swipeCard(page, -80);
      await page.keyboard.press('ArrowRight');
      await expect(dateButton(page)).toContainText(shortDateLabel('2026-12-03'));

      await openCard(page, '?date=2026-12-04&v=test&film=tt0074958');
      await expect(dateButton(page)).toContainText(shortDateLabel('2026-12-03'));
      await expect(page).not.toHaveURL(/[?&](date|film)=/);
    });

    test('the archive starts one calendar year back', async ({ page }) => {
      await page.clock.setFixedTime(new Date(2027, 4, 31, 12));
      await openCard(page, '?date=2026-05-31');
      await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
      await expect(page.locator('.day-strip button').first()).toHaveAttribute(
        'aria-current',
        'date'
      );

      await page.keyboard.press('ArrowLeft');
      await swipeCard(page, 80);
      await expect(page).toHaveURL(/date=2026-05-31/);

      await dateButton(page).click();
      await expect(page.getByRole('button', { name: 'Previous month' })).toBeDisabled();
      const lastUnavailableDay = page.locator('[data-iso="2026-05-30"]');
      await expect(lastUnavailableDay).toBeDisabled();
      await expect(lastUnavailableDay.locator('.date-dot.is-on')).toHaveCount(0);
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('[data-iso="2026-05-31"]')).toBeFocused();
      await page.keyboard.press('Escape');

      await page.goto('/?date=2026-05-30');
      await expect(dateButton(page)).toContainText(shortDateLabel('2027-05-31'));
      await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
      await expect(page).not.toHaveURL(/[?&](date|film)=/);
    });

    test('the first year of the archive starts on 1 January 2026', async ({ page }) => {
      await page.clock.setFixedTime(new Date(2026, 11, 12, 12));
      await openCard(page, '?date=2026-01-01');
      await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
      await expect(page.locator('.day-strip button').first()).toHaveAttribute(
        'aria-current',
        'date'
      );

      await page.keyboard.press('ArrowLeft');
      await swipeCard(page, 80);
      await expect(page).toHaveURL(/date=2026-01-01/);

      await dateButton(page).click();
      await expect(page.getByRole('grid', { name: 'January 2026' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Previous month' })).toBeDisabled();
      const lastUnavailableDay = page.locator('[data-iso="2025-12-31"]');
      await expect(lastUnavailableDay).toBeDisabled();
      await page.keyboard.press('Escape');

      await page.goto('/?date=2025-12-31');
      await expect(dateButton(page)).toContainText(shortDateLabel('2026-12-12'));
      await expect(page).not.toHaveURL(/[?&](date|film)=/);
    });

    test('N13 a vertical flick does not hide details', async ({ page }) => {
      await openCard(page);
      await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
      await swipeCard(page, 0, 90);
      await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
    });

    test('N14 a vertical flick keeps the recommendation', async ({ page }) => {
      await openCard(page, `?date=${SAMPLE.christmasEve}`);
      const heading = page.getByRole('heading', { level: 1 });
      const first = ((await heading.textContent()) ?? '').trim();

      await swipeCard(page, 0, 90);
      await expect(heading).toHaveText(first);
      await expect(page).toHaveURL(/date=2026-12-24/);
      await swipeCard(page, 0, -90);
      await expect(heading).toHaveText(first);
    });

    test('an installed app flick keeps the film without scrolling the card', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.clock.setFixedTime(new Date(2026, 11, 24, 12));
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'standalone', { value: true })
      );
      await openCard(page, '');

      const card = page.locator('main.card');
      const root = page.locator('html');
      const heading = page.getByRole('heading', { level: 1 });
      const first = await heading.innerText();

      await expect(root).toHaveCSS('overflow-y', 'hidden');
      await expect(card).toHaveCSS('touch-action', 'pinch-zoom');

      const touch = await page.context().newCDPSession(page);
      const flick = async (from: number, to: number) => {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: 180, y: from }],
        });
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: 180, y: to }],
        });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await flick(350, 440);
      await expect(heading).toHaveText(first);
      await expect(root).not.toHaveAttribute('data-swap', 'film');
      await flick(440, 350);
      await expect(heading).toHaveText(first);
      await expect(root).not.toHaveAttribute('data-swap', 'film');
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      await openFilms(page);
      await expect(root).not.toHaveCSS('overflow-y', 'hidden');
      await listButton(page).click();
      await expect(root).toHaveCSS('overflow-y', 'hidden');

      await page.setViewportSize({ width: 375, height: 250 });
      await expect(root).not.toHaveCSS('overflow-y', 'hidden');
      await expect(card).toHaveCSS('touch-action', 'auto');
    });
  });

  test('N05 day strip only appears away from today', async ({ page }) => {
    await page.goto('/');
    await waitForCard(page);
    await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);

    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await expect(page.locator('.day-strip')).toHaveClass(/is-active/);
    const selected = page.locator('.strip-day.is-selected');
    await expect(selected).toHaveAttribute('aria-current', 'date');
    await expect(selected).toHaveAttribute('tabindex', '0');
    const otherStops = await page
      .locator('.strip-day:not(.is-selected)')
      .evaluateAll((els) => els.map((el) => el.getAttribute('tabindex')));
    expect(otherStops.length).toBeGreaterThan(0);
    expect(otherStops.every((value) => value === '-1')).toBe(true);
    const ring = await selected.evaluate((el) => {
      (el as HTMLElement).focus({ focusVisible: true } as FocusOptions);
      const strip = el.closest('.day-strip')!.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const width = parseFloat(style.outlineWidth) || 0;
      const offset = parseFloat(style.outlineOffset) || 0;
      const outset = offset + width;
      return {
        width,
        outerTop: rect.top - outset,
        outerBottom: rect.bottom + outset,
        stripTop: strip.top,
        stripBottom: strip.bottom,
      };
    });
    expect(ring.width).toBeGreaterThan(0);
    expect(ring.outerTop).toBeGreaterThanOrEqual(ring.stripTop - 0.5);
    expect(ring.outerBottom).toBeLessThanOrEqual(ring.stripBottom + 0.5);
  });

  test('N06 strip dots mark days that have a film', async ({ page }) => {
    await openCard(page);
    await importSparseList(page);
    await openCard(page, `?date=${SPARSE.emptyDate}`);
    await expect(page.locator('.strip-day.is-selected .strip-dot')).not.toHaveClass(/is-on/);
    await expect(
      page
        .getByRole('button', { name: 'Tuesday 1 December 2026', exact: true })
        .locator('.strip-dot')
    ).toHaveClass(/is-on/);
    await expect(
      page
        .getByRole('button', { name: 'Thursday 3 December 2026, no film', exact: true })
        .locator('.strip-dot')
    ).not.toHaveClass(/is-on/);
  });

  test('N07 Back to today', async ({ page }) => {
    const iso = addLocalDays(-6);
    await openCard(page, `?date=${iso}`);
    const back = page.getByRole('button', { name: '6 days ago · Back to today' });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
    await expect(page.locator('.day-strip')).not.toHaveClass(/is-active/);
  });

  test('N08 the relative day names yesterday and N days ago', async ({ page }) => {
    await openCard(page, `?date=${addLocalDays(-1)}`);
    await expect(page.getByRole('button', { name: 'yesterday · Back to today' })).toBeVisible();
    await openCard(page, `?date=${addLocalDays(-5)}`);
    await expect(page.getByRole('button', { name: '5 days ago · Back to today' })).toBeVisible();
  });

  test('N09 date control opens an in-page month, not the OS picker', async ({ page }) => {
    await openCard(page);
    await expect(page.locator('input[type=date]')).toHaveCount(0);
    await dateButton(page).click();
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toBeVisible();
    await expect(page.getByRole('grid', { name: 'November 2026' })).toBeVisible();
    await page.getByRole('gridcell', { name: 'Sunday 15 November 2026' }).click();
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toHaveCount(0);
    await expect(page).toHaveURL(/date=2026-11-15/);
    await expect(dateButton(page)).toContainText(shortDateLabel('2026-11-15'));
  });

  test('N10 the calendar can change month, jump to today, mark films, and close', async ({
    page,
  }) => {
    await openCard(page);
    await dateButton(page).click();
    const cal = page.getByRole('dialog', { name: 'Choose a date' });
    await expect(cal).toBeVisible();
    await cal.getByRole('button', { name: 'Previous month' }).click();
    await expect(page.getByRole('grid', { name: 'October 2026' })).toBeVisible();
    await cal.getByRole('button', { name: 'Next month' }).click();
    await expect(page.getByRole('grid', { name: 'November 2026' })).toBeVisible();
    await expect(cal.locator('.date-dot.is-on').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(cal).toHaveCount(0);

    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await dateButton(page).click();
    await cal.getByRole('button', { name: 'Today', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Back to today/ })).toHaveCount(0);
  });

  test('N11 ArrowDown opens the calendar; arrows move the focused day', async ({ page }) => {
    await openCard(page);
    await dateButton(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toBeVisible();
    await expect(page.locator('.date-day:focus')).toHaveAttribute('data-iso', SAMPLE.networkDate);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.date-day:focus')).toHaveAttribute('data-iso', '2026-11-28');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('grid', { name: 'December 2026' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Today', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toHaveCount(0);
  });

  test('N12 Home and Appearance swallow left and right arrows', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: /^Home country/ }).click();
    await expect(page.getByRole('listbox', { name: 'Home country' })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /^Appearance/ }).click();
    await expect(page.getByRole('listbox', { name: 'Appearance' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
  });

  test('N15 vertical keys keep the recommendation', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.christmasEve}`);
    await page.locator('main.card').click();
    const heading = page.getByRole('heading', { level: 1 });
    const first = ((await heading.textContent()) ?? '').trim();

    await page.keyboard.press('ArrowDown');
    await expect(heading).toHaveText(first);
    await expect(page).toHaveURL(/date=2026-12-24/);
    await page.keyboard.press('ArrowUp');
    await expect(heading).toHaveText(first);
  });

  test('N16 ArrowDown and ArrowUp do not hide details when the day has one film', async ({
    page,
  }) => {
    await openCard(page);
    await importSparseList(page);
    await openCard(page);
    await page.locator('main.card').click();
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`date=${SAMPLE.networkDate}`));
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('link', { name: /IMDb/ })).toBeVisible();
  });

  test('N17 the card opens at its top after a scrolled Library', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 520 });
    await openCard(page);
    await openFilms(page);
    await page.locator('.title-row').nth(40).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    // Escape leaves the Library without scrolling up to the top bar first.
    await page.keyboard.press('Escape');
    await waitForCard(page);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('banner')).toBeInViewport();
  });
});
