import { expect, test } from '@playwright/test';
import { addFromPicker, chooseMetrics, compareView, fitFiles, importAll, nav, openData, openWithFolder, recordMeasure } from './support';


const bg = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe('Light and dark theme', () => {
  test('Theme follows the system', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openWithFolder(page, await fitFiles(1));
    expect(await bg(page)).toBe('rgb(29, 31, 35)');
    // The theme is set in Settings, its Display tab.
    await nav(page, 'Settings');
    await page.getByRole('tab', { name: 'Look & feel', exact: true }).click();
    await page.getByRole('radio', { name: 'Light' }).click();
    expect(await bg(page)).toBe('rgb(244, 245, 247)');
    await page.reload();
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    expect(await bg(page)).toBe('rgb(244, 245, 247)');
    await page.getByRole('radio', { name: 'System' }).click();
    expect(await bg(page)).toBe('rgb(29, 31, 35)');
  });
});

test.describe('Journeys', () => {
  test('Import, recompute, block definition, trend, export and A/B without the network', async ({ page }) => {
    const origins = new Set<string>();
    page.on('request', (r) => origins.add(new URL(r.url()).origin));
    // Runs on both watches, so a segment's efforts can be split by watch.
    await openWithFolder(page, await fitFiles(30, '2026-05-01'));
    await importAll(page);

    // The logo opens a splash: the app, what it is and its version; Esc closes it.
    await page.locator('.sidebar .brand').click();
    const splash = page.getByRole('dialog', { name: 'IsoStride' });
    await expect(splash).toContainText('An open platform for analysing your running training');
    await expect(splash).toContainText(/Version \d+\.\d+/);
    await expect(splash.getByRole('link', { name: 'Release notes' })).toHaveAttribute('href', /\/releases/);
    await page.keyboard.press('Escape');
    await expect(splash).toHaveCount(0);
    // The Data tab, the first of Settings: the folder and what it holds, recompute, another folder.
    await openData(page);
    await expect(page).toHaveURL(/\/settings$/);
    // Links kept from when it was a screen of its own (/folder, then /data) lead to it.
    for (const old of ['/folder', '/data']) {
      await page.goto(old);
      await expect(page).toHaveURL(/\/settings$/);
      await expect(page.getByRole('tab', { name: 'Data', exact: true })).toHaveAttribute('aria-selected', 'true');
    }
    const facts = page.getByLabel('What the folder holds');
    await expect(page.locator('.folder-name')).toContainText('data');
    await expect(facts).toContainText(/Runs\d+/);
    await expect(facts).toContainText('FIT files read30');
    // Another folder, a choice of its own in the accent; the notes and Recompute everything (for a repair)
    // folded under Logs until opened.
    const folderCard = page.getByRole('region', { name: 'Folder', exact: true });
    await expect(folderCard.locator('.folder-top').getByRole('button', { name: 'Change folder…' })).toHaveClass(/primary/);
    await expect(folderCard.getByRole('button', { name: 'Recompute everything' })).toBeHidden();
    await folderCard.locator('.folder-logs summary').click();
    await expect(folderCard.locator('.folder-logs')).toContainText('Every FIT file of the folder is imported by itself');
    // Integrations: COROS, not connected in this browser, offers to connect.
    const integrations = page.getByRole('region', { name: /^Integrations/ });
    await expect(integrations.getByRole('region', { name: 'COROS', exact: true })).toContainText('Not connected');
    await expect(integrations.getByRole('button', { name: 'Connect COROS' })).toBeVisible();
    // Recompute everything from the FIT files.
    await page.getByRole('button', { name: 'Recompute everything' }).click();
    await page.getByRole('alertdialog', { name: 'Recompute everything?' }).getByRole('button', { name: 'Recompute' }).click();
    await expect(page.getByText(/^Recomputed \d+ runs/)).toBeVisible({ timeout: 60_000 });
    // Back and forward through the screens seen.
    await nav(page, 'Fitness');
    await expect(page.getByRole('heading', { name: 'Fitness', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByLabel('What the folder holds')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Forward' })).toBeEnabled();
    await page.getByRole('button', { name: 'Forward' }).click();
    await expect(page.getByRole('heading', { name: 'Fitness', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Forward' })).toBeDisabled();
    await page.getByRole('button', { name: 'Back' }).click();

    // Block definition: on the Analysis screen, take a suggested route segment (about 4.5 min, so pace, not HR).
    await nav(page, 'Comparisons');
    // Analysis opens empty; the segment is taken from the picker.
    await expect(page.getByText('Start a comparison with + Add segment or run.')).toBeVisible();
    await expect(page.locator('.item-chip')).toHaveCount(0);
    await addFromPicker(page, /^1\.6 km/);
    await expect(page.locator('.item-chip')).toHaveCount(1, { timeout: 30_000 });

    // Analysis: the block over time, its pace chosen at the Y axis.
    await chooseMetrics(page, ['Pace']);
    await expect(page.getByRole('img', { name: 'Over time · Pace (min/km)' })).toBeVisible({ timeout: 30_000 });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    expect((await download).suggestedFilename()).toMatch(/-instances\.csv$/);

    // A/B: the efforts split by watch, a series each in Distribution.
    await compareView(page, 'Distribution');
    await page.getByRole('combobox', { name: 'Series', exact: true }).selectOption({ label: 'Watch' });
    await expect(page.getByRole('group', { name: 'Series shown' }).locator('.series-key')).toHaveCount(2, { timeout: 30_000 });
    await expect.poll(async () => new Set(await page.locator('.dist-bar').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-group')))).size).toBe(2);

    const external = [...origins].filter((o) => o !== 'http://localhost:4173');
    await recordMeasure('externalRequests', external.length);
    expect(external).toEqual([]);
  });
});
