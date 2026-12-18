import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:4173/Portfolio-Assistant/';

// The demo tests run against the production demo build: run `npm run build` first. The component
// tests use the pages in tests/e2e/site, built from source when the tests start, and the consumer
// test a site built from the packed package by tests/e2e/consumer/serve.js.
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  // In CI, also write an HTML report; it includes the performance measurements as annotations.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', grepInvert: /@mobile/, use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', grepInvert: /@mobile/, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', grepInvert: /@mobile/, use: { ...devices['Desktop Safari'] } },
    // Phone-sized smoke tests, tagged @mobile.
    { name: 'mobile-chromium', grep: /@mobile/, use: { ...devices['Pixel 7'] } },
    { name: 'mobile-webkit', grep: /@mobile/, use: { ...devices['iPhone 15'] } },
  ],
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url,
      reuseExistingServer: false,
    },
    {
      command:
        'npx vite build --config tests/e2e/site/vite.config.ts && npx vite preview --config tests/e2e/site/vite.config.ts',
      url: 'http://127.0.0.1:4174/plain.html',
      reuseExistingServer: false,
    },
    {
      // A site built from the packed package, as a consumer would build it.
      command: 'node tests/e2e/consumer/serve.js',
      url: 'http://127.0.0.1:4175/apps/portfolio/',
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
