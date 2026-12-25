import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/** The networks of the Motion screen and a video of a runner: on the author's computer, not in the pipeline (README, Development). */
const MOTION = path.join(import.meta.dirname, 'test_data/motion');
const networks = fs.existsSync(path.join(MOTION, 'films/test_scenario_1.mp4')) && fs.existsSync(path.join(MOTION, 'models')) && fs.readdirSync(path.join(MOTION, 'models')).length >= 2;

/**
 * End-to-end tests run against the static export, served like any static host.
 * Chromium stands for Chrome, Edge and Opera; WebKit (Safari) checks the not-supported
 * message. Playwright's Firefox build does not start on this macOS (Darwin 27); Firefox
 * takes the same code path as Safari (no showDirectoryPicker).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  // The journeys gate the change: no retries and no test.only left behind.
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['json', { outputFile: 'reports/playwright.json' }]],
  use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run -s build && node scripts/static-server.mjs .next-build 4173 app',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
      timeout: 300_000,
    },
    // The site (apps/site), for its own budget (e2e/site.spec.ts), served the same way.
    {
      command: 'npm run -s build -w @isostride/site && node scripts/static-server.mjs ../site/.next-build 4174 site',
      url: 'http://localhost:4174',
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /unsupported|motion-networks/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /unsupported/ },
    // An analysis with the networks and the graphics card, in the installed Chrome
    ...(networks ? [{
      name: 'networks', testMatch: /motion-networks/,
      use: { ...devices['Desktop Chrome'], channel: 'chrome', launchOptions: { args: ['--enable-unsafe-webgpu'], ignoreDefaultArgs: ['--disable-gpu'] } },
    }] : []),
  ],
});
