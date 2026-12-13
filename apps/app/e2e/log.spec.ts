import { expect, test } from '@playwright/test';
import { fitFiles, importAll, nav, openWithFolder, readText } from './support';

/**
 * The measurements of the runner in the Log (scenario "Measurement added in the Log"; requirements "A day's
 * measurements in the Log", "Zones that change with fitness", "Settings show the measured values"): a day
 * opened from the calendar, what to measure picked from tiles, a value added, stepped and refused outside
 * its range, shown as a chip on its day; from Settings, the Log opened with the heart rate zones to measure
 * as shares of the maximum; an entry removed. A day's note: written, shown on its day, kept on closing, emptied away.
 */
test.describe('Measurements in the Log', () => {
  test('Note of a day written in the Log', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWithFolder(page, await fitFiles(6, '2026-11-02'));
    await importAll(page);
    await page.getByRole('radio', { name: 'Calendar' }).click();
    const day = page.getByRole('region', { name: 'Calendar of runs' }).locator('.cal-day:not(.other)').filter({ has: page.locator('.run-tile') }).first();
    await day.hover();
    await day.getByRole('button', { name: /^Measurements and note of / }).click();
    const dialog = page.getByRole('dialog');
    const note = dialog.getByRole('textbox', { name: 'Note', exact: true });
    await expect(dialog.getByRole('button', { name: 'Save note' })).toHaveCount(0);
    await note.fill('Ill, a cold');
    await dialog.getByRole('button', { name: 'Save note' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Saved');
    await page.keyboard.press('Escape');
    // On its day in the calendar; opened from there with the note focused, no measurement made of it.
    await expect(day.locator('.note-chip')).toHaveText('Ill, a cold');
    await day.getByRole('button', { name: 'Note: Ill, a cold' }).click();
    await expect(note).toBeFocused();
    await expect(dialog.locator('.measure-entries li')).toHaveCount(0);
    // Typed and the dialog closed without Save: kept all the same.
    await note.fill('Ill, a cold and a fever');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(day.locator('.note-chip')).toHaveText('Ill, a cold and a fever');
    await expect.poll(async () => Object.values(JSON.parse(await readText(page, '.isostride/user/day-notes.json')).notes)).toEqual(['Ill, a cold and a fever']);
    // Emptied and saved, it is gone.
    await day.locator('.note-chip').click();
    await note.fill('');
    await dialog.getByRole('button', { name: 'Save note' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Saved');
    await page.keyboard.press('Escape');
    await expect(day.locator('.note-chip')).toHaveCount(0);
  });

  test('Measurement added in the Log', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWithFolder(page, await fitFiles(6, '2026-11-02'));
    await importAll(page);
    await page.getByRole('radio', { name: 'Calendar' }).click();
    const calendar = page.getByRole('region', { name: 'Calendar of runs' });
    const day = calendar.locator('.cal-day:not(.other)').filter({ has: page.locator('.run-tile') }).first();
    await day.hover();
    await day.getByRole('button', { name: /^Measurements and note of / }).click();
    const dialog = page.getByRole('dialog');
    const tiles = dialog.getByRole('radiogroup', { name: 'What did you measure?' });
    const form = () => dialog.getByRole('form', { name: /^New entry/ });
    const saved = () => expect(dialog.getByRole('status')).toHaveText('Saved · loads recomputed', { timeout: 60_000 });
    // Each tile shows what held that day: the resting heart rate 60 until measured, the maximum from the runs.
    await expect(tiles.getByRole('radio', { name: /^Resting heart rate/ })).toContainText('60 bpm');
    await expect(tiles.getByRole('radio', { name: /^Maximum heart rate/ })).toContainText('from the runs');
    await tiles.getByRole('radio', { name: /^Maximum heart rate/ }).click();
    await form().getByLabel('Value').fill('190');
    await form().getByLabel('Note').fill('hill test');
    await form().getByRole('button', { name: 'Add to the Log' }).click();
    await saved();
    await expect(dialog.locator('.measure-entries li')).toHaveCount(1);
    await expect(dialog.locator('.measure-entries')).toContainText('190 bpm');
    await expect(dialog.locator('.measure-entries')).toContainText('hill test');
    // The resting heart rate: − steps it by 1 bpm; outside its range it is said and not added; Enter adds.
    await tiles.getByRole('radio', { name: /^Resting heart rate/ }).click();
    await form().getByRole('button', { name: 'Less' }).click();
    await expect(form().getByLabel('Value')).toHaveValue('59');
    await form().getByLabel('Value').fill('300');
    await expect(form().getByRole('alert')).toHaveText('Outside its range.');
    await expect(form().getByRole('button', { name: 'Add to the Log' })).toBeDisabled();
    await form().getByLabel('Value').fill('59');
    await form().getByLabel('Value').press('Enter');
    await saved();
    await expect(dialog.locator('.measure-entries li')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    // Chips on the day; the file holds the entries, both on that day, and the current values are theirs.
    await expect(day.locator('.measure-chip')).toHaveText(['Max HR 190', 'Resting HR 59']);
    const settings = JSON.parse(await readText(page, '.isostride/user/settings.json'));
    expect(settings.measurements.map((m: { kind: string; value: unknown }) => [m.kind, m.value])).toEqual([['maxHr', 190], ['restHr', 59]]);
    expect(new Set(settings.measurements.map((m: { day: string }) => m.day)).size).toBe(1);
    expect(settings.performance).toMatchObject({ restHr: 59, maxHr: 190 });

    // From Settings › Metrics, the heart rate zones are measured in the Log: today opens with their form focused,
    // and as shares of the maximum they preview Z1–Z5 by the maximum measured.
    await nav(page, 'Settings');
    await page.getByRole('tab', { name: 'Metrics' }).click();
    await expect(page.getByLabel('Heart rate zones', { exact: true }).locator('.zone-chip')).toHaveCount(5);
    await page.getByRole('link', { name: 'New measurement: Heart rate zones' }).click();
    await expect(page).toHaveURL(/\/\?day=\d{4}-\d\d-\d\d&add=zones%3AheartRate$/);
    const zones = dialog.getByRole('form', { name: 'New entry: Heart rate zones' });
    await expect(zones.getByLabel('Value')).toBeFocused();
    await zones.getByRole('radio', { name: '% of max HR' }).click();
    await expect(zones.getByLabel('Value')).toHaveValue('60, 70, 80, 90');
    await expect(zones.locator('.zone-chip')).toHaveText(['Z1 < 114', 'Z2 114–133', 'Z3 133–152', 'Z4 152–171', 'Z5 ≥ 171']);
    await zones.getByRole('button', { name: 'Add to the Log' }).click();
    await saved();
    await expect(dialog.locator('.measure-entries')).toContainText('60, 70, 80, 90 % of max HR = 114, 133, 152, 171');
    // Removed, after the question: the day is empty again.
    await dialog.getByRole('button', { name: 'Remove Heart rate zones' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await saved();
    await expect(dialog.locator('.measure-entries li')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Settings › Models shows the values as measured, with since when they hold.
    await nav(page, 'Settings');
    await page.getByRole('tab', { name: 'Models' }).click();
    const rest = page.getByRole('group', { name: 'Resting heart rate' });
    await expect(rest).toContainText('59 bpm');
    await expect(rest).toContainText('since Nov 9, 2026');
    await expect(page.getByRole('group', { name: 'Maximum heart rate' })).toContainText('190 bpm');

    // Performance › Physiology: the values measured over time, beside the other kinds of evidence (shown in Performance
    // as measurements): the heart rates as lines that hold from entry to entry, the value now and since when; a view with
    // nothing measured leads to the Log.
    await nav(page, 'Fitness');
    await page.getByRole('tab', { name: 'Physiology' }).click();
    const measured = page.getByRole('region', { name: 'Physiology' });
    const now = measured.getByLabel('Measured now');
    await expect(now).toContainText('Resting heart rate59 bpmmeasured · since Nov 9, 2026');
    await expect(now).toContainText('Maximum heart rate190 bpmmeasured · since Nov 9, 2026');
    // A value not measured is the model's, and said so (each marked measured or deduced from a model): the lactate thresholds as Seiler's shares of the maximum.
    await expect(now.locator('[data-origin="model"]')).toHaveText(['Lactate threshold heart rate165 bpmfrom the model87 % of your maximum heart rate (Seiler)', 'Aerobic threshold heart rate156 bpmfrom the model82 % of your maximum heart rate (Seiler)']);
    await expect(measured.getByRole('img', { name: 'Heart rates over time' })).toBeVisible();
    await measured.getByRole('radio', { name: 'Thresholds' }).click();
    await expect(measured.getByLabel('Measured now').locator('[data-origin="measured"]')).toHaveCount(0);
    await expect(measured.getByLabel('Measured now').locator('[data-origin="model"]').first()).toContainText('from the model');
    await expect(measured.getByRole('img', { name: 'Lactate thresholds over time' })).toBeVisible();
    // Body: no weight measured, and VO2max as the heart rate model gives it, dashed.
    await measured.getByRole('radio', { name: 'Body' }).click();
    await expect(measured.getByLabel('Measured now').locator('[data-origin="model"]')).toHaveText([/^VO2max\d+\.\d ml\/kg\/minfrom the modelVO2max from heart rate · 28-day median$/]);
    await expect(measured.getByRole('img', { name: 'VO2max over time' })).toBeVisible();
    await expect(measured.locator('polyline.tc-line.tc-vo2hr')).toHaveAttribute('stroke-dasharray', '5 4');
  });
});
