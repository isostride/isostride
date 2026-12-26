import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fakeFolderPicker, fitFiles, importAll, madeHistory, openData, openWithFolder, putFitFiles, putRuns, putText, readData, readText, recordMeasure } from './support';

/** The serious or critical WCAG 2.2 AA violations axe finds on the page. */
const violations = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations
  .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`);

test.describe('Pick data folder', () => {
  test('First launch picks folder', async ({ page }) => {
    await fakeFolderPicker(page, { wizard: true });
    await page.goto('/');
    await putFitFiles(page, await fitFiles(1));
    await expect(page.getByRole('button', { name: 'Choose data folder' })).toBeVisible();
    // The folder is the wizard's first step (in a private window it is asked for again): its steps ahead.
    await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveText(['1Data folder', '2Your runs', '3You', '4Zones', '5Gear', '6Load model', '7Look & feel', '8Done']);
    await expect(page.getByRole('heading', { name: 'Choose your data folder' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Choose data folder' }).click();
    // The setup wizard opens by itself on a folder nothing was set in (requirement "Setup wizard"): the runs
    // imported, the heart rates, the zones, the load model, then all saved at once.
    await expect(page).toHaveURL(/\/setup$/);
    await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveText(['✓Data folder', '2Your runs', '3You', '4Zones', '5Gear', '6Load model', '7Look & feel', '8Done']);
    const step = (name: string) => page.getByRole('region', { name, exact: true });
    // The runs import by themselves, no button to press (the app takes every file of the folder by itself).
    await expect(step('Your runs').getByRole('button', { name: /^Import/ })).toHaveCount(0);
    await expect(step('Your runs')).toContainText(/FIT files\s*1\s*Runs imported\s*1/, { timeout: 60_000 });
    await expect(step('Your runs').getByRole('status')).toHaveText(/^Imported: each new file/);
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Next' }).click();
    await step('You').getByLabel('Resting heart rate').fill('52');
    await step('You').getByLabel('Maximum heart rate').fill('188');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(step('Zones')).toContainText('These are the defaults');
    await step('Zones').getByRole('button', { name: 'From max HR' }).click();
    await expect(step('Zones').getByLabel('Heart rate zones')).toHaveValue('113, 132, 150, 169');
    // Every metric's zones, in groups; the running form's with their defaults, the bands of Garmin's running dynamics.
    await expect(step('Zones').getByRole('group')).toHaveText([/^Heart rate and pace/, /^Power/, /^Running form/, /^Other/]);
    await expect(step('Zones').getByLabel('Ground contact time zones')).toHaveValue('218, 249, 278, 309');
    await expect(step('Zones').getByLabel('Vertical oscillation zones')).toHaveValue('64, 82, 98, 116');
    await step('Zones').getByRole('button', { name: 'From critical power: Power' }).click();
    await expect(step('Zones').getByLabel('Power zones', { exact: true })).toHaveValue(/^\d+, \d+, \d+, \d+$/);
    await page.getByRole('button', { name: 'Next' }).click();
    // Gear: a pair of shoes, from the first run's day.
    await step('Gear').getByLabel('Name', { exact: true }).fill('Test shoes');
    await step('Gear').getByRole('button', { name: 'Add', exact: true }).click();
    await expect(step('Gear').getByRole('list', { name: 'Your gear' })).toContainText('Test shoes');
    await page.getByRole('button', { name: 'Next' }).click();
    const models = step('Load model').getByRole('radiogroup', { name: 'Load model' });
    await expect(models.getByRole('radio', { name: /Banister TRIMP/ })).toHaveAttribute('aria-checked', 'true');
    await expect(models.getByRole('radio', { name: /Banister TRIMP/ })).toContainText('Needs heart rate: 1 of 1 runs');
    await models.getByRole('radio', { name: /rTSS/ }).click();
    // Its values with it: the threshold pace (here a wrong one holds the step), the time constants under Fitness and fatigue.
    await step('Load model').getByLabel('Threshold pace').fill('4:1');
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
    await step('Load model').getByLabel('Threshold pace').fill('4:10');
    await page.getByRole('button', { name: 'Next' }).click();
    // Display: the theme, the map, the menu and the run chart, as in Settings.
    await expect(step('Look & feel').getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
    await expect(step('Look & feel').getByRole('group', { name: 'Lines' }).or(step('Look & feel').getByText('Lines', { exact: true }))).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(step('Done').getByRole('definition')).toHaveText(['1', '52 bpm', '188 bpm', '113, 132, 150, 169', '1 shoes · 0 straps', 'rTSS']);
    await page.getByRole('button', { name: 'Save and finish' }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
    const saved = JSON.parse(await readText(page, '.isostride/user/settings.json'));
    expect(saved.performance).toMatchObject({ load: 'rtss', restHr: 52, maxHr: 188, thresholdPace: 250, confirmed: true });
    expect(JSON.parse(await readText(page, '.isostride/user/gear.json')).gear).toMatchObject([{ name: 'Test shoes', type: 'shoes', to: null }]);
    expect(saved.zones.heartRate).toEqual([113, 132, 150, 169]);
    // What was typed is the runner's first measurements in the Log, all on the day of the first run.
    expect(saved.measurements.map((m: { kind: string; metric?: string; value: unknown }) => [m.kind, m.metric ?? '', m.value])).toEqual(expect.arrayContaining([['restHr', '', 52], ['maxHr', '', 188], ['thresholdPace', '', 250], ['zones', 'heartRate', [113, 132, 150, 169]]]));
    expect(new Set(saved.measurements.map((m: { day: string }) => m.day)).size).toBe(1);
    expect(JSON.parse(await readText(page, '.isostride/user/setup.json')).state).toBe('done');
    // From Settings at any time, filled with what is saved; Skip leaves it as it is.
    await page.locator('.sidebar').getByRole('link', { name: /Settings$/ }).click();
    await page.getByRole('link', { name: 'Setup wizard' }).click();
    await expect(page).toHaveURL(/\/setup$/);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(step('You').getByLabel('Resting heart rate')).toHaveValue('52');
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    // The handle is remembered in IndexedDB.
    const kept = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const req = indexedDB.open('strideprism');
      req.onsuccess = () => {
        const get = req.result.transaction('kv').objectStore('kv').get('folderHandle');
        get.onsuccess = () => resolve(!!get.result && get.result.name === 'data');
      };
    }));
    expect(kept).toBe(true);
  });
});

test.describe('Reopen same folder', () => {
  test('Miles chosen after a pace was typed in the setup leave it the pace it was', async ({ page }) => {
    await fakeFolderPicker(page, { wizard: true });
    await page.goto('/');
    await putRuns(page, madeHistory(2));
    await page.getByRole('button', { name: 'Choose data folder' }).click();
    await page.waitForURL(/\/setup$/);
    const next = page.getByRole('button', { name: 'Next', exact: true }), back = page.locator('.setup-nav').getByRole('button', { name: 'Back' });
    const step = (name: string) => page.getByRole('region', { name, exact: true });
    await step('Your runs').waitFor();
    for (const name of ['You', 'Zones', 'Gear', 'Load model']) { await next.click(); await step(name).waitFor(); if (name === 'You') await step(name).getByLabel('Maximum heart rate').fill('190'); }
    const pace = step('Load model').getByLabel('Threshold pace');
    await pace.fill('4:00');
    await next.click();
    await page.getByRole('radio', { name: 'Miles', exact: true }).click();
    await back.click();
    // 4:00 a kilometre is 6:26 a mile; back in kilometres it is what was typed
    await expect(pace).toHaveValue('6:26');
    await next.click();
    await next.click();
    await page.getByRole('button', { name: 'Save and finish' }).click();
    await page.waitForURL(/\/dashboard$/, { timeout: 60_000 });
    const kept = (await readData(page, '.isostride/user/settings.json')).measurements.find((m: { kind: string }) => m.kind === 'thresholdPace');
    expect(kept.value).toBeCloseTo(240, 6);
  });

  test('Later launch reopens folder', async ({ page }) => {
    await openWithFolder(page, await fitFiles(1));
    // A later launch: the remembered folder opens once access is confirmed (here, at once).
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Log' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose data folder' })).toHaveCount(0);
    await expect(page.locator('.sidebar .brand')).toHaveAttribute('aria-haspopup', 'dialog');
    // A folder set up before the wizard came (its settings saved, the wizard never gone through): it opens once there too.
    await putText(page, '.isostride/user/settings.json', JSON.stringify({ schemaVersion: 1, performance: { load: 'rtss', restHr: 55 } }));
    await page.evaluate(async () => {
      const user = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('data')).getDirectoryHandle('.isostride')).getDirectoryHandle('user');
      await user.removeEntry('setup.json');
    });
    await page.reload();
    await expect(page).toHaveURL(/\/setup$/);
  });
});

test.describe('Unsupported browser message', () => {
  test('Edge starts normally', async ({ page }) => {
    // Chromium stands for Chrome, Edge and Opera.
    await page.goto('/');
    await expect(page.getByText('Browser not supported')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Choose data folder' })).toBeVisible();
    await recordMeasure('supportedStartedChromium', 1);
  });
});

test.describe('Import FIT files', () => {
  test('Import new FIT files', async ({ page }) => {
    await openWithFolder(page, await fitFiles(3));
    await importAll(page);
    // The Runs screen opens on the calendar (scenario "Calendar shown and switched to a list"): a row
    // per week of 7 days with its totals, each run a tile; the weeks at a glance with up to 12 bars.
    const calendar = page.getByRole('region', { name: 'Calendar of runs' });
    await expect(calendar.locator('.run-tile')).toHaveCount(3);
    await expect(calendar.locator('.cal-week').first().locator('.cal-day')).toHaveCount(7);
    await expect(calendar.locator('.cal-week:has(.run-tile) .cal-total b').first()).toHaveText(/^\d+(\.\d)? km$/);
    // Grouped by month: a band with the month's name and totals, the weeks named by their ISO number.
    await expect(calendar.locator('.cal-month-band h3').first()).toHaveText(/^[A-Z][a-z]+ \d{4}$/);
    await expect(calendar.locator('.cal-month-band').filter({ hasText: / km · / }).first()).toContainText(/\d+ runs?$/);
    await expect(calendar.locator('.cal-week-name b').first()).toHaveText(/^W\d{1,2}$/);
    const glance = page.getByRole('region', { name: 'Weeks at a glance' });
    await expect(glance.getByRole('img')).toHaveAttribute('aria-label', /^Distance of the last \d+ weeks: /);
    const weeks = await calendar.locator('.cal-week').count();
    await expect(glance.locator('.glance-bar')).toHaveCount(Math.min(12, weeks));
    // A tile opens its run; back, the list shows the table, remembered after a reload.
    await calendar.locator('.run-tile').first().click();
    await expect(page).toHaveURL(/\/run\?id=/);
    await page.goBack();
    await page.getByRole('radio', { name: 'List' }).click();
    await expect(page.locator('table.data tbody tr.row')).toHaveCount(3);
    await page.reload();
    await expect(page.getByRole('radio', { name: 'List' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('table.data tbody tr.row')).toHaveCount(3);
  });
});

test.describe('Non-blocking processing', () => {
  test('UI responsive during import', async ({ page }) => {
    await openWithFolder(page, await fitFiles(40));
    // The folder imports by itself; the Data tab of Settings shows its progress.
    await page.locator('.sidebar').getByRole('link', { name: /Settings$/ }).click();
    await expect(page.getByText(/^Importing · \d+ \/ /)).toBeVisible();
    // While the worker imports, another screen opens at once.
    const t0 = Date.now();
    await page.locator('.sidebar').getByRole('link', { name: /Fitness$/ }).click();
    await expect(page.getByRole('heading', { name: 'Fitness', exact: true })).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(2000);
    // The import finished in the background.
    await expect(async () => {
      await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
      await expect(page.locator('.run-tile')).toHaveCount(40, { timeout: 2000 });
    }).toPass({ timeout: 60_000 });
  });
});

test.describe('New runs imported by themselves', () => {
  test('A run dropped into the folder is imported when the app comes back into view', async ({ page }) => {
    const files = await fitFiles(4, '2026-08-20');
    const later = (await fitFiles(5, '2026-08-20'))[4];
    await openWithFolder(page, files);
    const notice = page.locator('.toast-region .toast');
    // The folder chosen: all its files imported by themselves, said so; the first import marks nothing New.
    await expect(notice).toContainText('Imported 4 new runs from the folder.', { timeout: 60_000 });
    await expect(notice.locator('.added-runs li')).toHaveText([/./, /./, /./, 'and 1 more in the Log']);
    // A notice goes by itself after a few seconds, or at once by its ×.
    await notice.getByRole('button', { name: 'Close' }).click();
    await expect(notice).toHaveCount(0);
    await importAll(page);
    await expect(page.locator('.glance-dl')).toContainText('4 runs');
    await expect(page.locator('.new-chip')).toHaveCount(0);
    // A run dropped into the folder: when the window comes back into view, it is imported and said so.
    await putFitFiles(page, [later]);
    await page.waitForTimeout(2200);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(notice).toContainText('Imported 1 new run from the folder.', { timeout: 30_000 });
    await expect(page.locator('.glance-dl')).toContainText('5 runs');
    // What was added (requirement "New runs marked new"): the notice names the run, leading to it, and
    // the Runs screen marks it New, in the calendar and in the list, until it is seen.
    await expect(notice.locator('.added-runs li')).toHaveCount(1);
    await expect(notice.locator('.added-runs a')).toHaveAttribute('href', /\/run\?id=/);
    await expect(page.locator('.new-runs-bar')).toContainText('1 run added since you last looked');
    await expect(page.locator('.run-tile.new')).toHaveCount(1);
    await page.getByRole('radio', { name: 'List' }).click();
    await expect(page.locator('.runs-table .new-chip')).toHaveCount(1);
    await page.getByRole('button', { name: 'Mark as seen' }).click();
    await expect(page.locator('.new-chip')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Calendar' }).click();
    // Nothing new: another look imports nothing, and the notice goes after a few seconds.
    await expect(notice).toHaveCount(0, { timeout: 15_000 });
    await page.waitForTimeout(2200);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(1000);
    await expect(notice).toHaveCount(0);
  });
});

test.describe('Recompute on mismatch', () => {
  test('Data built by an older algorithm rebuilt by themselves when the app opens', async ({ page }) => {
    await openWithFolder(page, await fitFiles(3));
    await importAll(page);
    // The folder's data as an older version of the app left them.
    const manifest = JSON.parse(await readText(page, '.isostride/derived/manifest.json'));
    await putText(page, '.isostride/derived/manifest.json', JSON.stringify({ ...manifest, algorithmVersion: 0 }));
    await page.reload();
    const notice = page.locator('.toast-region .toast');
    await expect(notice).toContainText('Rebuilt 3 runs for this version of the app.', { timeout: 60_000 });
    await openData(page);
    await expect(page.locator('.banner.warn')).toHaveCount(0);
    expect(JSON.parse(await readText(page, '.isostride/derived/manifest.json')).algorithmVersion).toBeGreaterThan(0);
  });
});

test.describe('Phone reads from a copy', () => {
  test('The app read through a copy in the browser, the folder kept whole', async ({ page }) => {
    // As on an Android phone (ADR "A copy in the browser on phones"): the copy turned on for this browser.
    await page.addInitScript(() => localStorage.setItem('isostride.mirror', 'on'));
    await openWithFolder(page, await fitFiles(3));
    await importAll(page);
    await expect(page.locator('.run-tile')).toHaveCount(3);
    // The folder holds the whole data, the copy what the app wrote and read.
    const copyIndex = () => page.evaluate(async () => {
      const copies = await (await navigator.storage.getDirectory()).getDirectoryHandle('copies');
      for await (const [, h] of (copies as any).entries()) {
        try {
          const d = await (await (h as FileSystemDirectoryHandle).getDirectoryHandle('.isostride')).getDirectoryHandle('derived');
          return JSON.parse(await (await (await d.getFileHandle('runs-index.json')).getFile()).text()).runs.length;
        } catch { /* another copy */ }
      }
      return null;
    });
    expect(await copyIndex()).toBe(3);
    expect(JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs).toHaveLength(3);
    // Opened again: the runs read through the copy.
    await page.reload();
    await expect(page.locator('.run-tile')).toHaveCount(3);
    // The diagnostics say so.
    await page.goto('/settings?tab=about');
    await page.getByRole('button', { name: 'Run diagnostics' }).click();
    await expect(page.getByRole('textbox', { name: 'Diagnostics' })).toHaveValue(/copy in the browser: on/, { timeout: 30_000 });
    // The folder's data changed outside this browser (another stamp): the copy is dropped, the app opened again on the folder.
    const stamp = JSON.parse(await readText(page, '.isostride/derived/stamp.json'));
    await putText(page, '.isostride/derived/stamp.json', JSON.stringify({ ...stamp, stamp: 'elsewhere' }));
    await page.goto('/');
    // Left for a new copy, the app opened again on the folder, the old copy pruned: no copy holds the old stamp.
    const copyStamps = () => page.evaluate(async () => {
      const copies = await (await navigator.storage.getDirectory()).getDirectoryHandle('copies');
      const out: (string | null)[] = [];
      for await (const [, h] of (copies as any).entries()) {
        try {
          const d = await (await (h as FileSystemDirectoryHandle).getDirectoryHandle('.isostride')).getDirectoryHandle('derived');
          out.push(JSON.parse(await (await (await d.getFileHandle('stamp.json')).getFile()).text()).stamp);
        } catch { out.push(null); }
      }
      return out;
    });
    await expect(async () => expect(await copyStamps()).not.toContain(stamp.stamp)).toPass({ timeout: 30_000 });
    // The app opens itself again when it drops a copy: a reload of the test may cross it, so the runs are
    // looked for again until they show. Stuck without them, the screen, the address and the copies are
    // written to the log of the run.
    try {
      await expect(async () => {
        await page.goto('/');
        await expect(page.locator('.run-tile')).toHaveCount(3, { timeout: 10_000 });
      }).toPass({ timeout: 45_000 });
    } catch (e) {
      const seen = await page.evaluate(async () => {
        const names: string[] = [];
        try { for await (const [n] of ((await (await navigator.storage.getDirectory()).getDirectoryHandle('copies')) as any).entries()) names.push(n); } catch { /* none */ }
        return { url: location.href, text: document.body.innerText.slice(0, 600), copies: names };
      }).catch((err) => ({ error: String(err) }));
      console.log('Phone copy test, stuck:', JSON.stringify(seen));
      throw e;
    }
  });
});

