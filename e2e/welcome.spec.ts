import { filmRow, listButton, openYourList, SAMPLE, settingsButton } from './app';
import { expect, test } from './fixtures';

const INTRO = 'One film a day, picked for its connection to this date.';

test('a visitor who chose a home country gets the plain ticket', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
  await expect(page.getByText(INTRO)).toHaveCount(0);
});

test('Settings returns to the Library tab and preserves its import draft', async ({ page }) => {
  await page.goto('/');
  await openYourList(page);
  const draft = page.getByRole('textbox', { name: /paste IMDb links or IDs/ });
  await draft.fill('tt0133093');
  await settingsButton(page).click();
  await page.getByRole('button', { name: '← Library', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Add yours' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(draft).toHaveValue('tt0133093');

  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: '← Library', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Add yours' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(draft).toHaveValue('tt0133093');
});

test.describe('First visit', () => {
  test.use({ home: null, locale: 'en-US', timezoneId: 'Europe/Warsaw' });

  test('keeps the first reveal clear and shows a dismissible tip in Library', async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 757 });
    await page.goto('/');
    await settingsButton(page).click();
    await expect(page.getByRole('button', { name: 'Home country, Poland' })).toBeVisible();
    await settingsButton(page).click();
    const tip = page.getByRole('complementary', { name: 'Getting started' });
    await expect(tip).toHaveCount(0);
    await page.getByRole('button', { name: 'Read the clue' }).click();
    await expect(page.getByRole('heading', { name: 'Why today?' })).toBeFocused();
    await expect(tip).toHaveCount(0);
    await page.getByRole('button', { name: 'Reveal the film' }).click();
    await expect(page.locator('.card-title')).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Day' })).toBeInViewport({ ratio: 1 });
    await expect(tip).toHaveCount(0);
    await listButton(page).click();
    await expect(tip).toBeVisible();
    const search = page.getByRole('searchbox', { name: 'Search films' });
    await search.fill(SAMPLE.network.title);
    await expect(tip).toHaveCount(0);
    await expect(filmRow(page, SAMPLE.network.title)).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(tip).toBeVisible();
    await tip.getByRole('button', { name: 'Dismiss' }).click();
    await expect(search).toBeFocused();
    await page.reload();
    await expect(page.locator('.card-title')).toBeVisible();
    await listButton(page).click();
    await expect(search).toBeVisible();
    await expect(tip).toHaveCount(0);
  });

  test('the first ticket says what it is until a home country is chosen', async ({ page }) => {
    await page.goto('/');
    const intro = page.getByText(INTRO);
    await expect(intro).toBeVisible();
    await expect(page.getByText('Home country: Poland')).toBeVisible();
    await page.getByRole('button', { name: 'Read the clue' }).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Change home country' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
    await page.getByRole('button', { name: 'Home country, Poland' }).click();
    await page.getByRole('option', { name: 'Poland' }).click();
    await settingsButton(page).click();
    await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
    await expect(intro).toHaveCount(0);
  });

  test('later days open on the plain ticket', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fftd.firstVisit', '2027-02-19'));
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
    await expect(page.getByText(INTRO)).toHaveCount(0);
  });

  test('a dated link opens directly on the shared film', async ({ page }) => {
    await page.goto(`/?date=${SAMPLE.networkDate}&v=legacy&film=${SAMPLE.network.id}`);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Read the clue' })).toBeVisible();
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true });

    test('can change country and add a list from the main app', async ({ page }) => {
      await page.goto('/');
      await settingsButton(page).tap();
      await page.getByRole('button', { name: 'Home country, Poland' }).tap();
      await page.getByRole('option', { name: 'World' }).tap();
      await expect(page.getByRole('button', { name: 'Home country, World' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      const theme = await page.getByRole('button', { name: /^Appearance/ }).boundingBox();
      expect(theme!.x + theme!.width).toBeLessThanOrEqual(320);
      await settingsButton(page).tap();
      await openYourList(page);
      await expect(page.getByRole('heading', { name: 'Add your list' })).toBeVisible();
    });
  });
});
