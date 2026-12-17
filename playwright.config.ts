import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:4173/Portfolio-Assistant/';

// The demo tests run against the production demo build: run `npm run build` first. The component
// tests use the pages in tests/e2e/site, built from source when the tests start.
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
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
  ],
});
