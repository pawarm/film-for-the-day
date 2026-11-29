import { test as base } from '@playwright/test';

/**
 * Every test starts with Poland as home, so leads do not depend on the
 * runner's language. IndexedDB is empty: Playwright gives each test its own context.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      localStorage.setItem('fftd.homeRegion', 'PL');
    });
    await use(page);
  },
});

export { expect } from '@playwright/test';
