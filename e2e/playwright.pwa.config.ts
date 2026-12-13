import { defineConfig, devices } from '@playwright/test';

const port = 4174;
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '.',
  testMatch: 'pwa.smoke.ts',
  forbidOnly: !!process.env.CI,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin,
  },
  webServer: {
    command: `npm run preview -- --base /development/ --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: process.cwd(),
    url: `${origin}/development/`,
    reuseExistingServer: false,
  },
});
