import { alsoButton, dateButton, openCard, SAMPLE, shortDateLabel, waitForCard } from './app';
import { expect, test } from './fixtures';

test.describe('Card', () => {
  test('C01 C03 Network on 27 Nov with IMDb and Letterboxd', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('heading', { name: SAMPLE.network.title })).toBeVisible();
    await expect(page.locator('.card-reason')).toContainText(/premiered in the US/);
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

  test('C11 C12 empty day names the closest film and jumps to it', async ({ page }) => {
    await openCard(page, `?date=${SAMPLE.emptyDate}`);
    await expect(page.getByRole('heading', { name: 'Nothing on this day.' })).toBeVisible();
    await expect(page).toHaveTitle('Film for the Day');
    await expect(page.getByRole('button', { name: 'Hide details' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();

    await page.getByRole('button', { name: 'Godzilla Minus One, the day before.' }).click();
    await waitForCard(page);
    await expect(page).toHaveURL(/date=2026-12-01/);
    await expect(dateButton(page)).toContainText(shortDateLabel('2026-12-01'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Godzilla Minus One');
  });
});
