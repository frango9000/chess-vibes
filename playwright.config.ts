import { defineConfig, devices } from '@playwright/test';

const BASE_URL = 'http://localhost:4321/chess-vibes/';
const TOUCH_TAG: RegExp = /@touch/;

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
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, grepInvert: TOUCH_TAG },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, grepInvert: TOUCH_TAG },
    { name: 'touch-webkit', use: { ...devices['iPhone 15'] }, grep: TOUCH_TAG },
  ],
});
