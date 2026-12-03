import { test as base } from '@playwright/test';
import { TEST_TODAY } from './app';

/**
 * Every test starts with Poland as home, so leads do not depend on the
 * runner's language. Pass `home: null` to leave the first-visit guess in place.
 * IndexedDB is empty: Playwright gives each test its own context.
 */
export const test = base.extend<{ home: string | null }>({
  home: ['PL', { option: true }],
  page: async ({ page, home }, use) => {
    await page.clock.setFixedTime(TEST_TODAY);
    if (home) {
      await page.addInitScript((region: string) => {
        localStorage.setItem('fftd.homeRegion', region);
      }, home);
    }
    await use(page);
  },
});

export { expect } from '@playwright/test';
