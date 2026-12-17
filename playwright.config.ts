import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:4173/Portfolio-Assistant/';

// Runs against the production demo build: run `npm run build:demo` first.
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
