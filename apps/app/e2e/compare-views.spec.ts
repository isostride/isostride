import { expect, test } from '@playwright/test';
import { GEAR_AUTUMN, addFromPicker, chooseMetrics, compareView, fitFiles, importAll, nav, openRun, openWithFolder, putText, readText, setUpWithBlock, showList } from './support';

test.describe('Previous workout of a layout', () => {
  test('Previous workout opened in Compare', async ({ page }) => {
    // The runs of 2 to 29 March: two of them 5 min + 25 min + 2 × 3 min, on 2 and 29 March.
    await openWithFolder(page, await fitFiles(16, '2026-03-02'));
    await importAll(page);
    // The newest run, later on 29 March, is no workout: no such link.
    await openRun(page, 0);
    await expect(page.getByRole('link', { name: 'Compare this run' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Compare with the previous/ })).toHaveCount(0);
    await page.goBack();
    await page.getByRole('heading', { name: 'Log' }).waitFor();
    // The workout of that day: its link opens Compare, Over time, on the reps of every run of its layout.
    await openRun(page, 1);
    await page.getByRole('link', { name: 'Compare with the previous 5 min + 25 min + 2 × 3 min' }).click();
    await expect(page.getByRole('tablist', { name: 'Chart' }).getByRole('tab', { name: 'Over time' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.item-chip')).toContainText('Reps of 5 min + 25 min + 2 × 3 min');
    const chart = page.getByRole('img', { name: /^Over time · / }).first();
    await expect(chart).toBeVisible({ timeout: 60_000 });
    // The reps of both runs, 2 March and 29 March.
    await expect(chart.locator('.join-line')).toHaveCount(1);
  });
});

test.describe('Workouts and segments as one structure', () => {
  test('A run kept as a workout, its runs compared rep by rep', async ({ page }) => {
    // The runs of 2 to 29 March: two of them 5 min + 25 min + 2 × 3 min, on 2 and 29 March.
    await openWithFolder(page, await fitFiles(16, '2026-03-02'));
    await importAll(page);
    // A run of no reps has nothing to keep as a workout.
    await openRun(page, 0);
    await expect(page.getByRole('link', { name: 'Compare this run' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save as workout' })).toHaveCount(0);
    await page.goBack();
    await page.getByRole('heading', { name: 'Log' }).waitFor();
    // The workout of 29 March kept: the Workouts screen opens on it, its laps its steps.
    await openRun(page, 1);
    await page.getByRole('button', { name: 'Save as workout' }).click();
    await page.getByRole('heading', { name: 'Workouts', exact: true }).waitFor();
    const editor = page.getByRole('region', { name: 'Workout', exact: true });
    await expect(editor.getByLabel('Name')).toHaveValue(/^Workout of /);
    // Its runs compared: the reps of both runs lapped as its steps, named by it.
    await editor.getByRole('link', { name: 'Compare the runs done' }).click();
    await expect(page.locator('.item-chip')).toContainText('Reps of the workout Workout of ');
    const chart = page.getByRole('img', { name: /^Over time · / }).first();
    await expect(chart).toBeVisible({ timeout: 60_000 });
    await expect(chart.locator('.join-line')).toHaveCount(1);

    // Put on 2 March, the day of the other run of its layout: that run's laps named by its steps, each rep checked against its pace.
    await page.goBack();
    // Nothing new is planned on a day gone by: planned for today, then written into the file as planned for that day while it was to come.
    await editor.getByRole('button', { name: 'Put on the day' }).click();
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.length).toBe(1);
    const plan = JSON.parse(await readText(page, '.isostride/user/plan.json'));
    plan.schedule[0].day = '2026-03-02';
    await putText(page, '.isostride/user/plan.json', JSON.stringify(plan));
    await page.goto('/');
    await page.getByRole('heading', { name: 'Log' }).waitFor();
    // The run of 7.85 km, lapped as the workout; the other of that day, of one lap, is not the workout's.
    await showList(page);
    await page.getByRole('row', { name: /^Open the run of Mar 2, 2026 .* 7\.85 / }).click();
    const laps = page.getByRole('region', { name: 'Laps of the run' });
    await expect(laps.locator('.lap-plan')).toContainText('Workout of ');
    await expect(laps.locator('.lap-step').first()).toBeVisible();
    await expect(laps.locator('.lap-step', { hasText: /^Rep 1 of / })).toHaveCount(1);
    await expect(laps.locator('.lap-held').first()).toHaveAttribute('aria-label', /asked|held as asked|under|over/);
  });
});

test.describe('Values under the pointer', () => {
  test('A bin, a cell and a trend line say their values', async ({ page }) => {
    // The promenade northbound: passes from August to October, a trend over them.
    await setUpWithBlock(page, { files: fitFiles(200, '2026-08-03'), gear: GEAR_AUTUMN, block: /^1\.0 km northeast/ });
    await nav(page, 'Comparisons');
    await addFromPicker(page, /^1\.0 km northeast/);
    await chooseMetrics(page, ['Pace']);
    const chart = page.getByRole('img', { name: 'Over time · Pace (min/km)' });
    await expect(chart).toBeVisible();

    // The trend line pointed at, away from its points (the line itself tells about it): its value, its change, its noise.
    const line = chart.locator('.trend-line').first();
    await expect(line).toBeAttached();
    const box = (await chart.boundingBox())!;
    const [x1, y1, x2, y2] = await Promise.all(['x1', 'y1', 'x2', 'y2'].map(async (a) => Number(await line.getAttribute(a))));
    let shown = false;
    for (const f of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      await page.mouse.move(box.x + x1 + (x2 - x1) * f, box.y + y1 + (y2 - y1) * f);
      if (await page.locator('.trend-tip').count()) { shown = true; break; }
    }
    expect(shown).toBe(true);
    await expect(page.locator('.trend-tip')).toContainText('Trend');
    await expect(page.locator('.trend-tip')).toContainText('Change');
    await expect(page.locator('.trend-tip')).toContainText('Noise about the line');

    // A histogram's bin pointed at: its range and its share of the efforts; the share's axis marked in %.
    await compareView(page, 'Distribution');
    const bar = page.locator('.dist-bar').first();
    await expect(bar).toBeVisible();
    await expect(page.locator('.dist-plot svg text', { hasText: /^\d+ %$/ }).first()).toBeAttached();
    await bar.hover();
    const tip = page.locator('.dist-plot .tooltip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(/\d+ % · \d+ effort/);

    // A heatmap's cell pointed at: its two ranges and its efforts, in the two colours of Settings.
    await page.goto(`${new URL(page.url()).pathname}${new URL(page.url()).search}&dy=heartRate`);
    const cell = page.locator('.heat-cell').first();
    await expect(cell).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.heat-legend')).toContainText('Efforts in a cell');
    await cell.hover();
    await expect(page.locator('.heat-plot .tooltip')).toContainText('Heart rate (bpm)');
  });
});

test.describe('Same pace beside the resolution', () => {
  test('Same pace switched off and explained', async ({ page }) => {
    await setUpWithBlock(page, { files: fitFiles(200, '2026-08-03'), gear: GEAR_AUTUMN, block: /^1\.0 km northeast/ });
    await nav(page, 'Comparisons');
    await addFromPicker(page, /^1\.0 km northeast/);
    await chooseMetrics(page, ['Heart rate']);
    await expect(page.getByRole('img', { name: 'Over time · Heart rate (bpm)' })).toBeVisible();
    // On at first, said beside the y axis; its meaning in a bubble.
    const same = page.getByRole('checkbox', { name: 'Same pace' });
    await expect(same).toBeChecked();
    await expect(page.locator('.evened-mark')).toHaveText('at the same pace');
    await page.getByRole('button', { name: 'What is Same pace?' }).click();
    await expect(page.getByRole('note')).toContainText('mean pace');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('note')).toHaveCount(0);
    // Off: the raw values, in the link, the mark gone.
    await same.click();
    await expect(page).toHaveURL(/pace=raw/);
    await expect(page.locator('.evened-mark')).toHaveCount(0);
    // Not offered in Relation, whose axis may be the pace itself.
    await compareView(page, 'Relation');
    await expect(page.getByRole('checkbox', { name: 'Same pace' })).toHaveCount(0);
  });
});
