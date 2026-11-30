import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { recordMeasure } from './support';

/** A run of the repository's own fixtures, as the runner would pick it. */
const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../tests/fixtures/steady-5k.fit');

test.describe('Unsupported browser message', () => {
  test('Firefox gets message', async ({ page, browserName }) => {
    // Run in WebKit (Safari): like Firefox it has no showDirectoryPicker. Its private storage taken away too,
    // the library in the browser cannot be kept either: only then is the browser not supported.
    await page.addInitScript(() => { delete (StorageManager.prototype as { getDirectory?: unknown }).getDirectory; });
    await page.goto('/');
    await expect(page.getByText('Browser not supported')).toBeVisible();
    await expect(page.getByText(/Chrome, Edge or Opera/)).toBeVisible();
    // It does not start: no folder picker, no screens.
    await expect(page.getByRole('button', { name: 'Choose data folder' })).toHaveCount(0);
    await expect(page.locator('.sidebar')).toHaveCount(0);
    await recordMeasure(`unsupportedStarted_${browserName}`, 0);
  });
});

test.describe('Library in the browser', () => {
  test('Safari keeps runs in the browser', async ({ playwright }) => {
    // WebKit (Safari), in a profile of its own: Playwright's WebKit gives its private storage (OPFS) only to a
    // context kept on the disk, as Safari gives it to every window but a private one.
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'isostride-webkit-'));
    const context = await playwright.webkit.launchPersistentContext(profile, { baseURL: 'http://localhost:4173' });
    try {
      const page = context.pages()[0] ?? await context.newPage();
      // No folder of the disk, so the runner's FIT files are copied into the browser, and where they will be is
      // said before anything is copied ("chce abys za kazdym razem informowal gdzie leza dane").
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Keep your runs in this browser' })).toBeVisible();
      await expect(page.getByText('Where your data will be:')).toBeVisible();
      await expect(page.getByText(/in Safari on this device only, not in a folder you can open/)).toBeVisible();
      await expect(page.getByText('Browser not supported')).toHaveCount(0);
      await page.getByLabel('FIT files', { exact: true }).setInputFiles(FIXTURE);
      // The app opens on the library, the setup's first step imports the run by itself.
      await expect(page).toHaveURL(/\/setup$/);
      const runs = page.getByRole('region', { name: 'Your runs', exact: true });
      await expect(runs).toContainText('kept in Safari on this device only');
      await expect(runs).toContainText(/FIT files\s*1\s*Runs imported\s*1/, { timeout: 60_000 });
      await recordMeasure('libraryRunsImported_webkit', 1);
      await page.getByRole('button', { name: 'Skip setup' }).click();
      // Every screen says where the data are, and leads to the Data tab, which says it again with how to add more.
      const place = page.locator('.sidebar').getByRole('link', { name: /^Your data In Safari on this device only/ });
      await expect(place).toHaveAttribute('title', /^Your data are kept in Safari on this device only, not in a folder/);
      await recordMeasure('libraryPlaceSaid_webkit', 1);
      await place.click();
      await expect(page.getByText('Where your data are:')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Change folder…' })).toHaveCount(0);
      // The same file again: kept once.
      await page.getByLabel('FIT files', { exact: true }).setInputFiles(FIXTURE);
      await expect(page.getByText('1 file was in this browser already.')).toBeVisible();
      // Opened again, the app is on the library at once, nothing asked.
      await page.goto('/');
      await expect(page.locator('.sidebar').getByRole('link', { name: /^Your data In Safari/ })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Keep your runs in this browser' })).toHaveCount(0);
    } finally {
      await context.close();
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
});
