import { expect, test, type Page } from '@playwright/test';
import { readText } from './support';

/** The names of the folders in the browser's private storage. */
const stored = (page: Page) => page.evaluate(async () => {
  const names: string[] = [];
  for await (const [name] of (await navigator.storage.getDirectory() as unknown as { entries(): AsyncIterable<[string, unknown]> }).entries()) names.push(name);
  return names;
});

test.describe('Demo', () => {
  test('Demo opened from its link, looked around and left', async ({ page }) => {
    test.setTimeout(300_000);
    const workers: string[] = [];
    page.on('worker', (w) => workers.push(new URL(w.url()).search));
    // The link of the site: the app opens on the demo with nothing picked, saying what it is making.
    await page.goto('/dashboard?demo');
    await expect(page.getByRole('heading', { name: 'Preparing the demo' })).toBeVisible();
    // The app on the demo's last months, said to be a sample runner's on every screen (a sample runner, not a made-up one); the link's ?demo is gone.
    const bar = page.getByRole('complementary', { name: 'Demo data' });
    await expect(bar).toBeVisible({ timeout: 120_000 });
    await expect(bar).toContainText('A sample runner.');
    // The address of a worker changes with the policy of the host, which a browser keeps with the worker's script.
    expect(workers.length).toBeGreaterThan(0);
    for (const search of workers) expect(search).toMatch(/^\?policy=[0-9a-f]{12}$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    // No set-up wizard on it, and no folder was asked for.
    await expect(page).toHaveURL(/\/dashboard$/);
    // The earlier history comes in behind the app; when it is all there, two years of runs.
    await expect(bar.getByRole('status')).toHaveCount(0, { timeout: 240_000 });
    await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
    await page.getByRole('heading', { name: 'Log' }).waitFor();
    const all = page.getByRole('region', { name: 'Weeks at a glance' });
    await expect(all).toContainText(/5\d\d runs|6\d\d runs/, { timeout: 30_000 });
    // The runner the demo shows: a critical pace of about 3:15 /km, as the app fits it to the bests.
    await page.goto('/performance?tab=capacity&view=critical');
    await expect(page.locator('.perf-widget').first()).toContainText(/3:1[0-9] \/km/, { timeout: 60_000 });
    // The planner shown too (the demo once had no plan or workouts): the autumn's plan run, the base ahead, the
    // library of the workouts of both.
    const facts = page.locator('.sidebar nav');
    await expect(facts.locator('a[href="/workouts"]')).toContainText(/\d\d workouts in the library/);
    await expect(facts.locator('a[href="/plan"]')).toContainText(/% of the plan done|^Plan\s*Next /);
    await page.goto('/plan');
    const shown = page.getByRole('combobox', { name: 'The plan shown' });
    await expect(shown).toContainText('Autumn on the road', { timeout: 30_000 });
    await expect(shown).toContainText('Base after the break');
    await page.goto('/workouts');
    await expect(page.getByRole('region', { name: 'Library' })).toContainText('5 × 1 km');
    // Opened again, the demo is there at once: nothing is made a second time.
    await page.goto('/');
    await expect(bar).toBeVisible({ timeout: 20_000 });
    await expect(bar.getByRole('status')).toHaveCount(0);
    // Left: the choice of a folder of one's own, and the demo's data gone from the browser.
    // A video analysed in the demo goes with it, so that is asked first.
    await page.evaluate(async () => {
      let at = await (await navigator.storage.getDirectory()).getDirectoryHandle('IsoStride demo');
      for (const p of ['.isostride', 'motion', '20261201-081500-abcd']) at = await at.getDirectoryHandle(p, { create: true });
      const w = await (await at.getFileHandle('summary.json', { create: true })).createWritable();
      await w.write('{}');
      await w.close();
    });
    const leave = bar.getByRole('button', { name: 'Use your own data' }), asked = page.getByRole('alertdialog');
    await leave.click();
    await expect(asked).toContainText('Leave the demo?');
    await asked.getByRole('button', { name: 'Cancel' }).click();
    await expect(bar).toBeVisible();
    await leave.click();
    await asked.getByRole('button', { name: 'Leave and delete' }).click();
    await expect(page.getByRole('button', { name: 'Choose data folder' })).toBeVisible({ timeout: 30_000 });
    await expect(async () => expect(await stored(page)).not.toContain('IsoStride demo')).toPass({ timeout: 30_000 });
  });

  test('Demo offered on the Welcome screen', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the demo' }).click();
    await expect(page.getByRole('complementary', { name: 'Demo data' })).toBeVisible({ timeout: 120_000 });
    // In every tab of this browser until it is left: the Runs screen opened afresh is the demo's.
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Log' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('complementary', { name: 'Demo data' })).toBeVisible();
    // Settings on the demo (its COROS link once still worked there, and options that make no sense
    // in it are greyed out): COROS off, said why; no folder to change.
    await page.goto('/settings');
    await expect(page.getByRole('region', { name: 'COROS', exact: true }).getByText('Off in the demo', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Change folder…' })).toBeDisabled();
    // The Dashboard's form, far down the page: 1 year chosen, the page stays where it is ("klikniecie na 90 days ...
    // powodu przeskok do samej gory dashboard").
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.goto('/dashboard');
    const period = page.getByRole('radiogroup', { name: 'Period' }).first();
    await period.scrollIntoViewIfNeeded({ timeout: 60_000 });
    await expect(period.getByRole('radio', { name: '90 days' })).toBeChecked();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(200);
    await period.getByRole('radio', { name: '1 year' }).click();
    await expect(period.getByRole('radio', { name: '1 year' })).toBeChecked();
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(80);

    // Today on the Dashboard (the runner wanted a widget of the day): added in Customize, set in itself to show tomorrow too, the setting kept.
    await page.getByRole('button', { name: 'Customize' }).click();
    await page.getByRole('combobox', { name: 'Tile' }).selectOption({ label: 'Today: training and plan' });
    await page.getByRole('group', { name: 'Add a tile' }).getByRole('button', { name: 'Add' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    const today = () => page.locator('.dash-tile', { has: page.locator('.dash-today') });
    await expect(today().getByRole('region', { name: 'Today', exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(today().getByRole('region', { name: 'Tomorrow', exact: true })).toHaveCount(0);
    await today().getByRole('radio', { name: 'Today and tomorrow' }).click();
    await expect(today().getByRole('region', { name: 'Tomorrow', exact: true })).toBeVisible();
    // Shown at once, written a moment after: left before that, the setting was lost.
    await expect.poll(() => readText(page, '.isostride/user/dashboard.json', 'IsoStride demo')).toContain('"tomorrow"');
    await page.reload();
    await expect(today().getByRole('region', { name: 'Tomorrow', exact: true })).toBeVisible({ timeout: 30_000 });

    // A widget fills its tile: beside a taller one the workouts of the day reach the foot of theirs;
    // by itself in its row again, it is as tall as what it holds.
    await page.setViewportSize({ width: 1440, height: 900 });
    const height = async () => (await today().boundingBox())!.height;
    const alone = await height();
    const width = async (times: number) => {
      await page.getByRole('button', { name: 'Customize' }).click();
      for (let i = 0; i < times; i++) await page.getByRole('button', { name: /^Width of Load · Form/ }).click();
      await page.getByRole('button', { name: 'Done' }).click();
    };
    await width(1);
    await expect.poll(height, { timeout: 30_000 }).toBeGreaterThan(alone + 150);
    const left = () => today().evaluate((el) => el.querySelector('a.row-open')!.getBoundingClientRect().top - Math.max(...[...el.querySelectorAll('.dash-today-item, .dash-today-week')].map((x) => x.getBoundingClientRect().bottom)));
    await expect.poll(left).toBeLessThan(30);
    // Of today and tomorrow whichever has a workout: a day of the demo's plan may be one of rest.
    await expect(today().getByRole('listitem').getByRole('listitem').first()).toBeVisible();
    await width(2);
    await expect.poll(height, { timeout: 30_000 }).toBeLessThan(alone + 5);
  });
});
