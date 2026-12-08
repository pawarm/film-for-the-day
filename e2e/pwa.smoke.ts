import { SAMPLE } from './app';
import { expect, test } from './fixtures';

test('the development PWA loads its manifest and reopens offline', async ({
  baseURL,
  context,
  page,
}) => {
  const development = new URL('/development/', baseURL);
  await page.goto(`/development/?date=${SAMPLE.networkDate}`);
  const film = page.getByRole('heading', { name: SAMPLE.network.title, exact: true });
  await expect(film).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveCSS('padding-top', '0px');

  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute('href', /.+/);
  const manifestUrl = new URL(await manifestLink.evaluate((link: HTMLLinkElement) => link.href));
  expect(manifestUrl.href).toBe(new URL('manifest.webmanifest', development).href);
  const manifestResponse = await page.request.get(manifestUrl.href);
  await expect(manifestResponse).toBeOK();
  const manifest = await manifestResponse.json();
  expect(manifest).toMatchObject({
    name: 'Film for the Day Dev',
    start_url: './',
    scope: './',
    display: 'standalone',
    icons: expect.arrayContaining([expect.objectContaining({ src: 'icon-192-dev.png' })]),
  });
  expect(manifest).not.toHaveProperty('id');
  const icon = await page.request.get(new URL('icon-192-dev.png', manifestUrl).href);
  await expect(icon).toBeOK();
  expect(icon.headers()['content-type']).toContain('image/png');

  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(new URL('sw.js', development).href);

  await context.setOffline(true);
  const navigation = await page.reload();
  expect(navigation?.fromServiceWorker()).toBe(true);
  await expect(film).toBeVisible();
});

test('the installed iOS layout keeps a gap even with a zero top inset', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/development/');

  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(250, 244, 227)');
  await expect(page.locator('.app-shell')).toHaveCSS('padding-top', '12px');
});
