import { expect, test } from '@playwright/test';
import { fitFiles, importAll, nav, openWithFolder, readText } from './support';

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
    await nav(page, 'Plan');
    await page.getByRole('heading', { name: 'Plan', exact: true }).waitFor();
    await expect(page.getByRole('region', { name: 'Load, run and planned' })).toBeVisible();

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
    await page.getByRole('tab', { name: 'Plans' }).click();
    await page.getByRole('button', { name: 'New plan' }).click();
    const plan = page.getByRole('region', { name: 'Plan', exact: true });
    await plan.getByLabel('Name').fill('Ten weeks to 10K');
    await plan.getByRole('button', { name: 'Add to week 1, Tue' }).click();
    const pick = page.getByRole('dialog');
    await pick.getByLabel('A workout of the library', { exact: true }).selectOption({ label: 'Intervals 4 × 1 km · Run' });
    await pick.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(plan.locator('.plan-chip')).toHaveCount(1);
    // Dragged from Tuesday to Thursday in the grid.
    await plan.locator('.plan-chip').dragTo(plan.getByRole('button', { name: 'Add to week 1, Thu' }));
    await expect(plan.getByRole('button', { name: /, week 1, Thu$/ })).toBeVisible();
    // Saved by itself.
    await expect(plan.getByRole('status')).toHaveText('Saved');
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).plans.map((p: { name: string; days: { day: number }[] }) => [p.name, p.days.map((d) => d.day)])).toEqual([['Ten weeks to 10K', [3]]]);
    await plan.getByLabel('From', { exact: true }).fill('2026-11-30');
    await plan.getByRole('button', { name: /^Apply from / }).click();
    await expect(plan).toContainText('Applied from');
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.map((p: { day: string }) => p.day)).toEqual(['2026-11-30', '2026-12-03']);
    // Applied again on the same weeks: replaced, not doubled.
    await plan.getByRole('button', { name: /^Apply from / }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click();
    await expect(plan.locator('.plan-applied li')).toHaveCount(1);
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/user/plan.json')).schedule.map((p: { day: string }) => p.day)).toEqual(['2026-11-30', '2026-12-03']);
    // The form ahead as the plan has it.
    const ahead = page.getByRole('region', { name: 'Load, run and planned' });
    await expect(ahead).toContainText('Form after the last day planned');
    await expect(ahead.getByRole('img', { name: /^Fitness, fatigue and form/ })).toBeVisible();

    // COROS's tab, no account connected: said, the import not offered.
    await page.getByRole('tab', { name: 'COROS' }).click();
    await expect(page.getByText('COROS is not connected:')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import from COROS' })).toBeDisabled();
  });
});
