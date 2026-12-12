import { readFile } from 'node:fs/promises';
import {
  importSparseList,
  listButton,
  openCard,
  openList,
  openYourList,
  SAMPLE,
  SPARSE,
  waitForCard,
} from './app';
import { expect, test } from './fixtures';

test('Hide advances to another pick without marking the film watched', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  await openCard(page, '');
  const title = page.getByRole('heading', { level: 1 });
  const actions = page.getByRole('group', { name: 'Film actions' });
  const hide = actions.getByRole('button', { name: 'Hide', exact: true });

  await expect(title).toHaveText(SAMPLE.network.title);
  await expect(page.getByText('Viewing history', { exact: true })).toHaveCount(0);
  await hide.click();
  await expect(title).not.toHaveText(SAMPLE.network.title);
  await page.getByRole('button', { name: 'Undo hiding Network' }).click();
  await expect(title).toHaveText(SAMPLE.network.title);

  await hide.click();
  await expect(title).not.toHaveText(SAMPLE.network.title);
  const nextTitle = await title.innerText();
  await page.reload();
  await expect(title).toHaveText(nextTitle);

  await openList(page);
  await expect(page.getByRole('tab', { name: 'Watched (0)', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Hidden (1)', exact: true }).click();
  const remove = page.getByRole('button', { name: 'Unhide Network' });
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Hidden (0)', exact: true })).toBeVisible();
  await expect(page.getByText('You haven’t hidden any films.', { exact: false })).toBeVisible();
});

test('passing on the last pick shows the empty state and links to Hidden', async ({ page }) => {
  await openCard(page, `?date=${SPARSE.neighborDate}`);
  await importSparseList(page);
  await openYourList(page);
  await page.getByRole('checkbox', { name: 'Include the Film for the Day collection' }).uncheck();
  await listButton(page).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No more picks for this day.');
  await page.getByRole('button', { name: 'Manage hidden films' }).click();
  await expect(page.getByRole('tab', { name: 'Hidden (1)', exact: true })).toBeFocused();
  await page.getByRole('button', { name: `Unhide ${SPARSE.neighbor.title}` }).click();
  await listButton(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPARSE.neighbor.title);
});

test('a hidden-only backup restores the hidden film in another browser', async ({
  page,
  browser,
  baseURL,
}) => {
  const today = new Date(2026, 10, 27, 12);
  await page.clock.setFixedTime(today);
  await openCard(page, '');
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(SAMPLE.network.title);
  await openList(page);
  await page.getByRole('tab', { name: 'Watched (0)', exact: true }).click();
  const backupButton = page.getByRole('button', { name: 'Download backup' });
  await expect(backupButton).toBeVisible();
  await page.getByRole('tab', { name: 'Hidden (1)', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), backupButton.click()]);
  const backup = await readFile(await download.path());

  const other = await browser.newPage({ baseURL });
  try {
    await other.clock.setFixedTime(today);
    await other.addInitScript(() => localStorage.setItem('fftd.homeRegion', 'PL'));
    await openCard(other, '');
    const title = other.getByRole('heading', { level: 1 });
    await expect(title).toHaveText(SAMPLE.network.title);
    await openYourList(other);
    await other.locator('input[type=file]').setInputFiles({
      name: download.suggestedFilename(),
      mimeType: 'application/json',
      buffer: backup,
    });
    await other.getByRole('button', { name: 'Restore backup' }).click();
    await waitForCard(other);
    await expect(title).not.toHaveText(SAMPLE.network.title);
    await other.reload();
    await waitForCard(other);
    await expect(title).not.toHaveText(SAMPLE.network.title);
    await openList(other);
    await expect(other.getByRole('tab', { name: 'Watched (0)', exact: true })).toBeVisible();
    await other.getByRole('tab', { name: 'Hidden (1)', exact: true }).click();
    await expect(other.getByRole('button', { name: 'Unhide Network' })).toBeVisible();
  } finally {
    await other.close();
  }
});
