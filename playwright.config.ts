import { defineConfig, devices } from '@playwright/test';

const BASE_URL = 'http://localhost:4321/chess-vibes/';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'github' : 'list',
  use: { baseURL: BASE_URL },
  webServer: {
    command: 'node e2e/static-server.mjs',
    url: BASE_URL,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
