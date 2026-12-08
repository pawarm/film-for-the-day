import {
  importSparseList,
  listButton,
  openCard,
  openList,
  openYourList,
  SAMPLE,
  SPARSE,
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
