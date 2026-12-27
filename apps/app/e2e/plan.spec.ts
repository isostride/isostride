import { expect, test } from '@playwright/test';
import { fitFiles, importAll, nav, openWithFolder, putText, readText } from './support';

/**
 * The training planner (need "Training planner"): a workout built step by step in the library of the Plan screen,
 * put on a day and shown on the Log's calendar with what it comes to, moved there by dragging, opened as its day's
 * plan and removed in its editor; one of the library put on the day and moved by its day; a plan of weeks made from the library and applied to the calendar; COROS's tab without an
 * account connected. The day is Thursday 26 November 2026 (e2e/support).
 */
test.describe('Training planner', () => {
  test('Workout built, planned, moved and removed; plan applied', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWithFolder(page, await fitFiles(6, '2026-11-02'));
    await importAll(page);
    // The Plan screen: the load and form, then the plans; its library of workouts the Workouts screen.
    await nav(page, 'Plan');
    await page.getByRole('heading', { name: 'Plan', exact: true }).waitFor();
    await expect(page.getByRole('region', { name: 'Load, run and planned' })).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
    // The library a screen of the side menu, between Plan and Comparisons (workouts moved to the side menu,
    // in the order Plan, Workouts, Comparisons, the segments a tab of Comparisons); an old link to Settings' tab goes there.
    const screens = page.getByRole('navigation', { name: 'Screens' }).getByRole('link');
    const hrefs = await screens.evaluateAll((ls) => ls.map((l) => l.getAttribute('href')));
    expect(hrefs.indexOf('/workouts')).toBe(hrefs.indexOf('/plan') + 1);
    expect(hrefs.indexOf('/compare')).toBe(hrefs.indexOf('/workouts') + 1);
    await page.goto('/settings?tab=workouts');
    await page.waitForURL(/\/workouts$/);
    await page.getByRole('heading', { name: 'Workouts', exact: true }).waitFor();

    // An empty library starts from four common workouts.
    // A new workout not saved is let go by Discard, leaving nothing in the library.
    await page.getByRole('button', { name: 'New workout' }).click();
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByText('Pick a workout of the library, or make a new one.')).toBeVisible();
    // The empty library's note stays inside its card, unframed.
    const shelf = page.getByRole('region', { name: 'Library' });
    expect(await shelf.evaluate((l) => [...l.querySelectorAll('*')].every((e) => e.getBoundingClientRect().right <= l.getBoundingClientRect().right + 1))).toBe(true);
    expect(await shelf.locator('.plan-empty').evaluate((e) => getComputedStyle(e).borderTopStyle)).toBe('none');
    await page.getByRole('button', { name: 'Add an easy run, a tempo run, intervals and a long run' }).click();
    const library = page.getByRole('region', { name: 'Library' });
    for (const name of ['Easy run', 'Tempo run', 'Intervals 6 × 1 km', 'Long run']) await expect(library).toContainText(name);
    // The side menu's fact follows the library at once, not at the next screen.
    await expect(page.locator('.sidebar nav a[href="/workouts"]')).toContainText('4 workouts in the library');

    // A workout built: its name, a repeat of 4 × (1 km + 2:00 recovery) after the warm-up of a new workout.
    await page.getByRole('button', { name: 'New workout' }).click();
    const editor = page.getByRole('region', { name: 'Workout', exact: true });
    await editor.getByLabel('Name').fill('Intervals 4 × 1 km');
    await editor.getByRole('button', { name: '+ Repeat' }).click();
    await expect(editor.getByRole('group', { name: 'Repeat' })).toBeVisible();
    await expect(editor.getByRole('group', { name: /^Step / })).toHaveCount(3);
    await expect(editor.locator('.workout-sum')).toContainText('Time');
    await expect(editor.locator('.workout-sum')).toContainText('km');
    await expect(editor.getByRole('img', { name: /^The steps by their effort/ })).toBeVisible();
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Library' })).toContainText('Intervals 4 × 1 km');
    await expect.poll(async () => (await readText(page, '.isostride/user/plan.json')).includes('"repeat":4')).toBe(true);

    // Put on Saturday 28 November: on the Log's calendar, with its distance and time.
    await editor.getByLabel('The day to put it on').fill('2026-11-28');
    await editor.getByRole('button', { name: 'Put on the day' }).click();
    await nav(page, 'Log');
    const calendar = page.getByRole('region', { name: 'Calendar of runs' });
    const tile = calendar.getByRole('button', { name: /^Planned: Intervals 4 × 1 km/ });
    await expect(tile).toBeVisible();
    await expect(tile).toContainText('km');
    // Dragged to Sunday the 29th.
    const sunday = calendar.locator('.cal-week[data-week="2026-11-23"] .cal-day').nth(6);
    await tile.dragTo(sunday);
    await expect(sunday.getByRole('button', { name: /^Planned: Intervals/ })).toBeVisible();
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.map((p: { day: string }) => p.day)).toEqual(['2026-11-29']);

    // Its day opened: what it comes to, COROS not connected; removed from its editor.
    await sunday.getByRole('button', { name: /^Planned: Intervals/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Intervals 4 × 1 km');
    await expect(dialog).toContainText('Not on COROS');
    await dialog.getByRole('button', { name: 'Edit Intervals 4 × 1 km' }).click();
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(dialog).toContainText('Nothing planned');
    // A workout of the library put on the day from its dialog, then moved to Monday by its day.
    await dialog.getByRole('button', { name: 'Plan a workout' }).click();
    await dialog.getByLabel('A workout of the library', { exact: true }).selectOption({ label: 'Intervals 4 × 1 km · Run' });
    await expect(dialog.getByLabel('Name')).toHaveValue('Intervals 4 × 1 km');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.locator('.planned-card')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Edit Intervals 4 × 1 km' }).click();
    await dialog.getByLabel('Day', { exact: true }).fill('2026-11-30');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toContainText('Nothing planned');
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.map((p: { day: string }) => p.day)).toEqual(['2026-11-30']);
    await dialog.getByRole('button', { name: 'Close' }).click();

    // A plan of weeks: the workout on Tuesday of week 1, applied from Monday 30 November.
    await nav(page, 'Plan');
    await page.getByRole('button', { name: 'New plan' }).click();
    const plan = page.getByRole('region', { name: 'Plan', exact: true });
    // Its details in a dialog over the grid, opened with a new plan, saved as they are typed.
    const details = page.getByRole('dialog', { name: 'Details of the plan' });
    await details.getByLabel('Name').fill('Ten weeks to 10K');
    await details.getByRole('button', { name: 'Close' }).click();
    await expect(plan.getByRole('combobox', { name: 'The plan shown' })).toContainText('Ten weeks to 10K');
    await plan.getByRole('button', { name: 'Add to week 1, Tue' }).click();
    // One press on a workout of the library puts it there, Undo takes it back; Enter in the search takes the first found.
    const pick = page.getByRole('dialog', { name: 'Add to week 1, Tue' });
    await pick.getByRole('button', { name: /^Intervals 4 × 1 km/ }).click();
    await expect(pick).toHaveCount(0);
    await expect(plan.locator('.plan-chip')).toHaveCount(1);
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(plan.locator('.plan-chip')).toHaveCount(0);
    await plan.getByRole('button', { name: 'Add to week 1, Tue' }).click();
    await pick.getByLabel('Search the library').fill('4 × 1');
    await page.keyboard.press('Enter');
    await expect(plan.getByRole('button', { name: 'Intervals 4 × 1 km, week 1, Tue' })).toBeVisible();
    // A new one is built in the editor, from the same place.
    await plan.getByRole('button', { name: 'Add to week 1, Wed' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'New workout' }).click();
    await page.getByRole('dialog', { name: 'Edit Week 1, Wed' }).getByRole('button', { name: 'Cancel' }).click();
    // The week copied to two others at once, and over one that has workouts, said first; taken back with Undo.
    await plan.getByRole('button', { name: 'Copy… week 1' }).click();
    const copy = page.getByRole('dialog', { name: 'Edit Week 1' });
    await expect(copy.getByRole('checkbox', { name: /^W2/ })).toBeChecked();
    await copy.getByRole('checkbox', { name: /^W5/ }).check();
    await copy.getByRole('button', { name: 'Copy to 2 weeks' }).click();
    await expect(plan.locator('.plan-chip')).toHaveCount(3);
    await expect(plan.getByRole('button', { name: 'Intervals 4 × 1 km, week 5, Tue' })).toBeVisible();
    await plan.getByRole('button', { name: 'Copy… week 1' }).click();
    await expect(copy).toContainText('1 workout there is replaced.');
    await page.keyboard.press('Escape');
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(plan.locator('.plan-chip')).toHaveCount(1);
    // Dragged from Tuesday to Thursday in the grid; taken back with Undo, and dragged again.
    await plan.locator('.plan-chip').dragTo(plan.getByRole('button', { name: 'Add to week 1, Thu' }));
    await expect(plan.getByRole('button', { name: /, week 1, Thu$/ })).toBeVisible();
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(plan.getByRole('button', { name: /, week 1, Tue$/ })).toBeVisible();
    await plan.locator('.plan-chip').dragTo(plan.getByRole('button', { name: 'Add to week 1, Thu' }));
    await expect(plan.getByRole('button', { name: /, week 1, Thu$/ })).toBeVisible();
    // Saved by itself.
    await expect(plan.getByRole('status')).toHaveText('Saved');
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).plans.map((p: { name: string; days: { day: number }[] }) => [p.name, p.days.map((d) => d.day)])).toEqual([['Ten weeks to 10K', [3]]]);
    // A plan of one week to the race on Sunday 6 December: applied from Monday 30 November, the race day kept.
    await plan.getByRole('button', { name: 'Details…' }).click();
    await details.getByLabel('Weeks', { exact: true }).fill('1');
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
    const days = async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.map((p: { day: string }) => p.day);
    const apply = page.getByRole('dialog', { name: 'Edit Ten weeks to 10K' });
    await plan.getByRole('button', { name: 'Apply to the calendar…' }).click();
    await apply.getByLabel('Race day').fill('2026-12-06');
    await apply.getByRole('button', { name: /^Apply from / }).click();
    await expect(plan.locator('.plan-facts')).toContainText('Applied from');
    await expect(plan.locator('.plan-facts')).toContainText('race on');
    await expect(plan.locator('.plan-facts')).toContainText('Nothing of it due yet.');
    await expect.poll(days).toEqual(['2026-11-30', '2026-12-03']);
    // Applied again on the same weeks: replaced, not doubled.
    await plan.getByRole('button', { name: 'Apply to the calendar…' }).click();
    await expect(apply.locator('.plan-applied li')).toHaveCount(1);
    await apply.getByLabel('Race day').fill('2026-12-06');
    await apply.getByRole('button', { name: /^Apply from / }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click();
    await expect(apply).toHaveCount(0);
    await expect.poll(days).toEqual(['2026-11-30', '2026-12-03']);
    // The grid dated: the race on its day; a workout moved is not on the calendar until it is put there, and Undo takes that back.
    await expect(plan.locator('.plan-grid-day', { has: page.getByRole('button', { name: 'Plan of Dec 6' }) })).toContainText('Race day');
    await expect(plan.getByRole('group', { name: 'The plan and the calendar differ' })).toHaveCount(0);
    await plan.locator('.plan-chip').dragTo(plan.getByRole('button', { name: 'Add to week 1, Fri' }));
    const differ = plan.getByRole('group', { name: 'The plan and the calendar differ' });
    await expect(differ).toContainText('differ on 2 days from today: Dec 3, Dec 4.');
    await differ.getByRole('button', { name: 'Update the calendar from today' }).click();
    await expect.poll(days).toEqual(['2026-11-30', '2026-12-04']);
    await expect(differ).toHaveCount(0);
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(days).toEqual(['2026-11-30', '2026-12-03']);
    // Or the plan takes the calendar's days.
    await differ.getByRole('button', { name: 'Take the calendar’s days' }).click();
    await expect(differ).toHaveCount(0);
    await expect(plan.getByRole('button', { name: /, week 1, Thu$/ })).toBeVisible();
    // The form ahead as the plan has it.
    const ahead = page.getByRole('region', { name: 'Load, run and planned' });
    await expect(ahead).toContainText('Form on race day');
    // The chart is opened from the strip of figures, and stays open.
    await expect(ahead.getByRole('img')).toHaveCount(0);
    await ahead.getByRole('button', { name: 'Show the chart' }).click();
    await expect(ahead.getByRole('img', { name: /^Fitness, fatigue and form/ })).toBeVisible();
    await expect(ahead.getByRole('img', { name: /^Fitness, fatigue and form/ })).toContainText('Race day');

    // The planner with COROS, in Settings › Data under the account, none connected: the import not offered.
    await expect(page.getByRole('tab', { name: 'COROS' })).toHaveCount(0);
    await nav(page, 'Settings');
    const integrations = page.getByRole('region', { name: /^Integrations/ });
    // One card of COROS, not three: its account in its head, the planner's parts in it.
    const coros = integrations.getByRole('region', { name: 'COROS', exact: true });
    await expect(coros).toHaveCount(1);
    await expect(coros).toContainText('Not connected');
    const planner = coros.getByRole('group', { name: 'Workouts and plans with COROS' });
    await expect(planner.getByRole('button', { name: 'Import from COROS' })).toBeDisabled();
    // The calendar alone imported unless more is chosen.
    const parts = planner.getByRole('group', { name: 'What to import' });
    await expect(parts.getByLabel('The calendar')).toBeChecked();
    await expect(parts.getByLabel('The library')).not.toBeChecked();

    // The race day on the Log's calendar.
    await nav(page, 'Log');
    await expect(page.locator('.cal-week[data-week="2026-11-30"] .cal-day').nth(6).locator('.race-chip')).toHaveText('Race day');

    // On a phone the plan's grid fits the screen: a week a block, its days one under the other.
    await nav(page, 'Plan');
    await page.setViewportSize({ width: 390, height: 844 });
    const grid = page.getByRole('table', { name: 'The plan’s weeks' });
    await expect(grid).toBeVisible();
    expect(await grid.evaluate((g) => g.scrollWidth <= g.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('Plan and what was done of it on one grid', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Runs on 2, 4, 6, 7 and 9 November; today Thursday 26 November.
    await openWithFolder(page, await fitFiles(6, '2026-11-02'));
    await importAll(page);
    const easy = (id: string) => ({ id, name: 'Easy run', description: '', sport: 'run', sections: [{ kind: 'run', target: 'distance', value: 8000 }] });
    const plan = (id: string, name: string, weeks: number, days: number[]) => ({ id, name, overview: '', weeks, phases: [{ phase: 'base', weeks }], days: days.map((day) => ({ day, workouts: [easy(`${id}-${day}`)] })) });
    const onDays = (applied: string, days: string[]) => days.map((day) => ({ id: `${applied}-${day}`, day, applied, workout: easy(`w-${applied}-${day}`) }));
    await putText(page, '.isostride/user/plan.json', JSON.stringify({
      library: [], plans: [plan('old', 'Summer', 2, [0]), plan('now', 'Autumn', 8, [2, 3, 24, 30])],
      applied: [{ id: 'a-old', plan: 'old', start: '2026-08-03' }, { id: 'a-now', plan: 'now', start: '2026-11-02' }],
      schedule: [...onDays('a-old', ['2026-08-03']), ...onDays('a-now', ['2026-11-04', '2026-11-05', '2026-11-26', '2026-12-02'])],
    }));
    await page.reload();
    await nav(page, 'Plan');
    const screen = page.getByRole('region', { name: 'Plan', exact: true });
    // The plan running today, not the first of the list; this week and today told.
    await expect(screen.getByRole('combobox', { name: 'The plan shown' })).toHaveValue('now');
    const grid = screen.getByRole('table', { name: 'The plan’s weeks' });
    await expect(grid.locator('.plan-grid-row.current')).toHaveAttribute('data-week', '2026-11-23');
    await expect(grid.locator('.plan-grid-day.today')).toContainText('Nov 26');
    // Done or missed on the workout itself, the distance run of the planned on it and on its week.
    await expect(grid.locator('.plan-chip').first()).toContainText(/[\d.]+ of 8\.0 km/);
    await expect(grid.getByRole('button', { name: 'Easy run, week 1, Thu, Missed' })).toBeVisible();
    await expect(grid.locator('.plan-grid-row[data-week="2026-11-02"] .plan-week-total')).toContainText(/[\d.]+ of 16\.0 km/);
    // The whole week and its total on a laptop, and the first weeks above the fold.
    expect(await grid.evaluate((g) => g.scrollWidth <= g.clientWidth + 1)).toBe(true);
    expect(await grid.locator('.plan-grid-row').evaluateAll((rows) => rows.slice(1).filter((x) => x.getBoundingClientRect().bottom <= innerHeight).length)).toBeGreaterThanOrEqual(5);
    // Opened at this week: where it is on the screen nothing moves, on a lower one it is brought to its middle.
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.setViewportSize({ width: 1440, height: 560 });
    await page.reload();
    await expect(async () => {
      const box = (await grid.locator('.plan-grid-row.current').boundingBox())!;
      expect(Math.abs(box.y + box.height / 2 - 280)).toBeLessThan(40);
    }).toPass({ timeout: 10_000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    // A day opens the calendar's plan of it.
    await grid.getByRole('button', { name: 'Plan of Nov 4' }).click();
    await expect(page.getByRole('dialog').locator('.planned-card')).toHaveCount(1);
    await page.keyboard.press('Escape');
    // On a phone the weeks gone by are folded, their days a press away.
    await page.setViewportSize({ width: 390, height: 844 });
    const first = grid.locator('.plan-grid-row[data-week="2026-11-02"]');
    await expect(first.locator('.plan-chip').first()).toBeHidden();
    await first.getByRole('button', { name: 'Show its days' }).click();
    await expect(first.locator('.plan-chip').first()).toBeVisible();
    await expect(grid.locator('.plan-grid-row.current .plan-chip')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('Plan told apart from the runs in the Log', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Runs on 2, 4, 6, 7 and 9 November; today Thursday 26 November.
    await openWithFolder(page, await fitFiles(6, '2026-11-02'));
    await importAll(page);
    // An easy run of the starters put on a day with a run, on a day without one gone by, and on the last day of the year.
    await nav(page, 'Workouts');
    await page.getByRole('button', { name: 'Add an easy run, a tempo run, intervals and a long run' }).click();
    const editor = page.getByRole('region', { name: 'Workout', exact: true });
    await expect(editor.getByLabel('Name')).toHaveValue('Easy run');
    // Nothing is put on a day gone by; what was planned for one while it was to come is written into the file.
    await editor.getByLabel('The day to put it on').fill('2026-11-25');
    await expect(editor.getByRole('button', { name: 'Put on the day' })).toBeDisabled();
    for (const day of ['2026-11-26', '2026-11-27', '2026-12-31']) {
      await editor.getByLabel('The day to put it on').fill(day);
      await editor.getByRole('button', { name: 'Put on the day' }).click();
    }
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.map((p: { day: string }) => p.day).sort()).toEqual(['2026-11-26', '2026-11-27', '2026-12-31']);
    const plan = JSON.parse(await readText(page, '.isostride/user/plan.json'));
    const gone: Record<string, string> = { '2026-11-26': '2026-11-04', '2026-11-27': '2026-11-05' };
    for (const p of plan.schedule) p.day = gone[p.day] ?? p.day;
    await putText(page, '.isostride/user/plan.json', JSON.stringify(plan));
    await page.reload();

    await nav(page, 'Log');
    const calendar = page.getByRole('region', { name: 'Calendar of runs' });
    const day = (d: string, i: number) => calendar.locator(`.cal-week[data-week="${d}"] .cal-day`).nth(i);
    // Opened at this week, in the middle of what the calendar shows under its heads held at the top (or as near as
    // the page scrolls); the weeks planned ahead above it.
    await expect(async () => {
      const box = (await calendar.locator('.cal-week.current').boundingBox())!;
      const head = (await calendar.locator('.cal-head').boundingBox())!;
      const [y, end] = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]);
      expect(y).toBeGreaterThan(0);
      expect(box.y).toBeGreaterThan(head.y + head.height);
      expect(box.y + box.height).toBeLessThan(900);
      expect(Math.abs(box.y + box.height / 2 - (head.y + head.height + 900) / 2) < 40 || y >= end - 1).toBe(true);
    }).toPass({ timeout: 10_000 });
    // This week and today stand out, each named: the week in its first column, the day in its date.
    await expect(calendar.locator('.cal-week', { hasText: 'This week' })).toHaveAttribute('data-week', '2026-11-23');
    await expect(calendar.locator('.cal-day', { hasText: 'Today' }).locator('.cal-date')).toHaveText('26 Today');
    expect(await day('2026-11-23', 3).evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(await day('2026-11-23', 2).evaluate((e) => getComputedStyle(e).backgroundColor));
    // The weeks at a glance stop at this week: the plan's weeks to come are on the calendar, not run.
    await expect(page.locator('.glance-now')).toContainText('This week');
    // Done: the plan a strip over its run, the two one tile; the run's own tag left to the plan's name.
    const done = day('2026-11-02', 2).locator('.cal-entry');
    await expect(done).toHaveCount(1);
    await expect(done.getByRole('button', { name: /^Planned: Easy run, / })).toBeVisible();
    await expect(done.locator('a.run-tile')).toHaveCount(1);
    await expect(done.locator('.run-tile-tag')).toHaveCount(0);
    // Missed: a struck line, without what it would have come to.
    const missed = day('2026-11-02', 3).getByRole('button', { name: 'Planned: Easy run, Missed' });
    await expect(missed.locator('.plan-tile-name')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(missed).not.toContainText('km');
    // A day gone by takes no new plan, its own still opens; today and the days to come do.
    await expect(day('2026-11-02', 3).getByRole('button', { name: /^Plan of / })).toHaveCount(0);
    await expect(day('2026-11-23', 2).getByRole('button', { name: /^Plan of / })).toHaveCount(0);
    await expect(day('2026-11-23', 3).getByRole('button', { name: /^Plan of / })).toHaveCount(1);
    await expect(day('2026-11-23', 4).getByRole('button', { name: /^Plan of / })).toHaveCount(1);
    await missed.click();
    await expect(page.getByRole('dialog').locator('.planned-card')).toHaveCount(1);
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Plan a workout' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // To come: an outline, dashed and unfilled, where a run is a filled tile.
    const ahead = day('2026-12-28', 3).getByRole('button', { name: 'Planned: Easy run, Planned' });
    await expect(ahead).toHaveCSS('border-top-style', 'dashed');
    await expect(ahead).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(day('2026-11-02', 4).locator('a.run-tile')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    // A week's plan under what was run, as a share on a bar; a week with nothing run its plan alone.
    const week = calendar.locator('.cal-week[data-week="2026-11-02"] .cal-total');
    await expect(week.getByRole('img', { name: /^\d+ % of the plan$/ })).toBeVisible();
    await expect(week).toContainText(/of [\d.]+ km planned/);
    await expect(calendar.locator('.cal-week[data-week="2026-12-28"] .cal-plan-week')).toContainText('Plan');
    // No switches nor Planner button in the Log's head: they are in Settings and the side menu.
    const head = page.locator('.page-head');
    await expect(head.getByRole('checkbox')).toHaveCount(0);
    await expect(head.getByRole('link', { name: 'Planner' })).toHaveCount(0);

    // The plan hidden from Settings › Screens › Log, kept in the data folder; the Log follows.
    await nav(page, 'Settings');
    await page.getByRole('tab', { name: 'Screens', exact: true }).click();
    await page.getByRole('radiogroup', { name: 'Screens' }).getByRole('radio', { name: 'Log' }).click();
    const card = page.getByRole('region', { name: 'Calendar', exact: true });
    await expect(card.getByRole('checkbox', { name: /^Measurements/ })).toBeChecked();
    await card.getByRole('checkbox', { name: /^Plan/ }).uncheck();
    await expect.poll(async () => JSON.parse((await readText(page, '.isostride/user/screens.json')) || '{}').log).toEqual({ measurements: true, plan: false, videos: true });
    await nav(page, 'Log');
    await expect(calendar.locator('a.run-tile').first()).toBeVisible();
    await expect(calendar.locator('.plan-tile')).toHaveCount(0);
  });
});
