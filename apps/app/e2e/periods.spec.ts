import { expect, test } from '@playwright/test';
import { fitFiles, importAll, nav, openWithFolder } from './support';

test.describe('Analysis as a pivot', () => {
  test('Rows, columns, values and a filter set, the totals read', async ({ page }) => {
    await openWithFolder(page, await fitFiles(12, '2026-09-01'));
    await importAll(page);
    await nav(page, 'Statistics');
    await page.getByRole('heading', { level: 1, name: 'Statistics' }).waitFor();
    // As Comparisons: the saved pivots first (none yet), a new one started from the head.
    await expect(page.getByText('Start with + New pivot.')).toBeVisible();
    await page.getByRole('button', { name: '+ New pivot' }).click();
    // Its editor at once, by week with no value yet: nothing shows before Save.
    const fresh = page.getByRole('dialog', { name: /New pivot/ });
    await expect(fresh.getByRole('group', { name: 'Rows' }).getByRole('button', { name: 'Remove Week' })).toBeVisible();
    await expect(fresh.getByRole('group', { name: 'Values' }).getByRole('button', { name: /^Remove / })).toHaveCount(0);
    await expect(page).toHaveURL(/\/statistics$/);
    await fresh.getByRole('button', { name: 'The usual values' }).click();
    await fresh.getByRole('button', { name: 'Save' }).click();

    // By week at first, newest first, the week in progress so far; the usual values, the load's sum charted.
    const table = page.getByRole('region', { name: 'The pivot' });
    await expect(table.getByRole('button', { name: 'Runs count' })).toBeVisible();
    await expect(table.locator('tbody tr').first()).toContainText('so far');
    await expect(table.getByRole('button', { name: 'Load sum' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('region', { name: 'Load · sum' }).getByRole('img')).toBeVisible();

    // Several values on one chart: a second head joins it, each unit on its own scale; drawn as lines when chosen.
    await table.getByRole('button', { name: 'Distance sum' }).click();
    await expect(table.getByRole('button', { name: 'Distance sum' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/col=distance\.sum%2Cload\.sum/);
    const both = page.getByRole('region', { name: 'Distance · sum, Load · sum' });
    await expect(both).toContainText('each value on its own scale');
    await expect(both.locator('polyline.tc-line')).toHaveCount(0);
    // The way it is drawn is set with the pivot's other fields, under its pencil, not on the chart; by the values until chosen.
    await expect(both.getByRole('radio')).toHaveCount(0);
    const drawnAs = async (name: string) => {
      await page.getByRole('button', { name: /^Edit Runs · count/ }).click();
      const kinds = page.getByRole('dialog', { name: /^Edit Runs · count/ }).getByRole('radiogroup', { name: 'Chart as' });
      await kinds.getByRole('radio', { name, exact: true }).click();
      await expect(kinds.getByRole('radio', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    };
    await page.getByRole('button', { name: /^Edit Runs · count/ }).click();
    await expect(page.getByRole('dialog').getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await drawnAs('Lines');
    await expect(page).toHaveURL(/chart=line/);
    await expect(both.locator('polyline.tc-line')).toHaveCount(2);
    // A head clicked again leaves the chart; the last one stays.
    await table.getByRole('button', { name: 'Distance sum' }).click();
    await expect(table.getByRole('button', { name: 'Distance sum' })).toHaveAttribute('aria-pressed', 'false');
    await table.getByRole('button', { name: 'Load sum' }).click();
    await expect(table.getByRole('button', { name: 'Load sum' })).toHaveAttribute('aria-pressed', 'true');
    // Auto again: drawn by the values, nothing of it in the link.
    await drawnAs('Auto');
    await expect(page).not.toHaveURL(/chart=/);

    // The pivot a chip in the head, as Compare's items: its pencil opens the editor of its four fields.
    const edit = async () => {
      await page.getByRole('button', { name: /^Edit Runs · count/ }).click();
      return page.getByRole('dialog', { name: /^Edit Runs · count/ });
    };
    let dialog = await edit();
    const rowsField = dialog.getByRole('group', { name: 'Rows' });
    await expect(rowsField.getByRole('button', { name: 'Remove Week' })).toBeVisible();
    const values = dialog.getByRole('group', { name: 'Values' });
    // A value's aggregate changed in place; nothing changes before Save.
    await values.getByRole('combobox', { name: 'Aggregate of Distance' }).selectOption({ label: 'max' });
    await expect(page).not.toHaveURL(/values=/);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page).toHaveURL(/values=runs\.count%2Cdistance\.max/);

    // The runs counted alone, by year and its months, and the day of the week: the total is every run.
    dialog = await edit();
    for (const name of ['Distance · max', 'Time · sum', 'Load · sum', 'Heart rate · mean', 'Pace · mean']) {
      await dialog.getByRole('group', { name: 'Values' }).getByRole('button', { name: `Remove ${name}` }).click();
    }
    await dialog.getByRole('group', { name: 'Rows' }).getByRole('button', { name: 'Remove Week' }).click();
    await dialog.getByRole('combobox', { name: 'Add a level to Rows' }).selectOption({ label: 'Year' });
    await dialog.getByRole('combobox', { name: 'Add a level to Rows' }).selectOption({ label: 'Month' });
    await dialog.getByRole('combobox', { name: 'Add a level to Columns' }).selectOption({ label: 'Weekday' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page).toHaveURL(/rows=year%2Cmonth/);
    await expect(page).toHaveURL(/cols=weekday/);
    await expect(table.getByRole('columnheader', { name: 'Monday' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Overall' })).toBeVisible();
    const total = table.locator('tfoot td').last();
    await expect(total).toHaveText('12');
    // The chart along the finest level of periods of the rows: the months, not the years above them.
    await expect(page.getByRole('region', { name: 'Runs · count' })).toContainText(/The last \d+ months?/);
    // As a pie: the runs' parts by the day of the week, every run in the middle.
    const runsChart = page.getByRole('region', { name: 'Runs · count' });
    await drawnAs('Pie');
    await expect(page).toHaveURL(/chart=pie/);
    await expect(runsChart.locator('.pie-slice').first()).toBeAttached();
    await expect(runsChart.getByRole('img', { name: 'Runs · count' })).toContainText('12');
    await expect(runsChart.locator('.pie-legend')).toContainText('Monday');
    // The year a group of its months, its subtotal on its own row: folded, its months hidden.
    const year = table.getByRole('row').filter({ has: page.getByRole('button', { name: 'Fold 2026' }) });
    await expect(year.locator('td').last()).toHaveText('12');
    await expect(table.getByRole('rowheader', { name: /September 2026/ })).toBeVisible();
    await table.getByRole('button', { name: 'Fold 2026' }).click();
    await expect(table.getByRole('rowheader', { name: /September 2026/ })).toHaveCount(0);
    await table.getByRole('button', { name: 'Unfold 2026' }).click();
    await expect(table.getByRole('rowheader', { name: /September 2026/ })).toBeVisible();

    // Filtered by a day of the week: a condition's chip, fewer runs, the pivot's chip marked.
    dialog = await edit();
    const filter = dialog.getByRole('group', { name: 'Filter' });
    await filter.getByRole('combobox', { name: 'Add a filter' }).selectOption({ label: 'Weekday' });
    const editor = dialog.getByRole('group', { name: 'Filter by Weekday' });
    await editor.getByRole('checkbox').first().check();
    await editor.getByRole('button', { name: 'Done' }).click();
    await expect(filter.getByRole('button', { name: /^Weekday: / })).toBeVisible();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page).toHaveURL(/filter=/);
    await expect(page.locator('.pivot-chip')).toContainText('Filtered');
    const kept = Number(await total.textContent());
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(12);
    // Taken away: every run again.
    dialog = await edit();
    await dialog.getByRole('group', { name: 'Filter' }).getByRole('button', { name: 'Remove Weekday' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(total).toHaveText('12');
    // × closes the pivot for the list of the saved ones.
    await page.getByRole('button', { name: 'Close the pivot' }).click();
    await expect(page).toHaveURL(/\/statistics$/);
    await expect(page.getByRole('button', { name: '+ New pivot' })).toBeVisible();
  });

  test('A pivot saved under a name, changed, and opened again from the list', async ({ page }) => {
    await openWithFolder(page, await fitFiles(6, '2026-09-01'));
    await importAll(page);
    await nav(page, 'Statistics');
    await page.getByRole('heading', { level: 1, name: 'Statistics' }).waitFor();
    await page.goto('/statistics?rows=year%2Cmonth&values=runs.count');
    await page.getByRole('region', { name: 'The pivot' }).waitFor();

    await page.getByRole('button', { name: 'Save pivot' }).click();
    const dialog = page.getByRole('dialog', { name: 'Save pivot' });
    await expect(dialog.getByLabel('Name of the pivot')).toHaveValue('Runs · count · by Year › Month');
    await dialog.getByLabel('Name of the pivot').fill('Runs by month');
    await dialog.getByRole('button', { name: 'Save pivot' }).click();
    await expect(page).toHaveURL(/[?&]a=an-/);
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();

    // Changed: something to save again.
    await page.getByRole('button', { name: /^Edit Runs · count/ }).click();
    const editor = page.getByRole('dialog', { name: /^Edit Runs · count/ });
    await editor.getByRole('combobox', { name: 'Add a value' }).selectOption({ label: 'Distance' });
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Save changes…' })).toBeVisible();

    // The list Analysis opens with: the saved one, its levels, opened by its row as it was saved.
    await page.goto('/statistics');
    const list = page.getByRole('table', { name: 'Saved pivots' });
    await expect(list.getByRole('row', { name: /Runs by month/ })).toContainText('Year › Month');
    await list.getByRole('button', { name: 'Open Runs by month' }).click();
    await expect(page).toHaveURL(/rows=year%2Cmonth/);
    await expect(page.getByRole('button', { name: /^Edit Runs · count · by Year › Month$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();

    // A suggested pivot kept with a click, as Compare's: saved, and no longer suggested.
    await page.goto('/statistics');
    const suggested = page.getByRole('group', { name: 'Suggested pivots' });
    await suggested.getByRole('button', { name: 'Add Weekly training' }).click();
    await expect(list.getByRole('button', { name: 'Open Weekly training' })).toBeVisible();
    await expect(suggested.getByRole('button', { name: 'Add Weekly training' })).toHaveCount(0);
    // Counted in the side menu, as the screens' facts follow it.
    await nav(page, 'Log');
    await expect(page.locator('.sidebar').getByRole('link', { name: /Statistics$/ })).toHaveAccessibleDescription('2 saved pivots');

    // Pinned to the Dashboard (the runner wanted Statistics pinned there): a saved pivot from its row, and the pivot shown from its chart.
    await page.goto('/statistics');
    const pinSaved = list.getByRole('button', { name: 'Pin Weekly training to the dashboard' });
    await pinSaved.click();
    await expect(pinSaved).toHaveAttribute('aria-pressed', 'true');
    await list.getByRole('button', { name: 'Open Runs by month' }).click();
    const pinChart = page.locator('.pivot-chart').getByRole('button', { name: /^Pin Runs · count.* to the dashboard$/ });
    await pinChart.click();
    await expect(pinChart).toHaveAttribute('aria-pressed', 'true');
    await nav(page, 'Dashboard');
    await expect(page.getByRole('region', { name: 'Weekly training', exact: true }).getByRole('link', { name: 'Statistics →' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('region', { name: /^Runs · count/ }).getByRole('link', { name: 'Statistics →' })).toBeVisible();
  });

  test('The fitness markers of Capacity as values: critical pace and power, VDOT', async ({ page }) => {
    await openWithFolder(page, await fitFiles(12, '2026-09-01'));
    await importAll(page);
    await page.goto('/statistics?rows=month&values=cs.last,cp.last,vdot.last,thresholdPace.last,thresholdPower.last');
    const table = page.getByRole('region', { name: 'The pivot' });
    // The Log's threshold power named apart from the critical power of Capacity.
    for (const name of ['Critical pace last', 'Critical power last', 'VDOT last', 'Threshold power last']) await expect(table.getByRole('button', { name })).toBeVisible();
    // The pace fitted to the runs' best efforts, as Performance › Capacity shows it, the last of the months under them.
    await expect(table.locator('tfoot td').first()).toHaveText(/^\d+:\d\d min\/km$/, { timeout: 30_000 });
    // The threshold pace, none in the Log: the model's at each run, the critical speed of the 90 days up to it.
    await expect(table.locator('tfoot td').nth(3)).toHaveText(/^\d+:\d\d min\/km$/);
    // The group offered in the editor's list of values.
    await page.getByRole('button', { name: /^Edit Critical pace · last/ }).click();
    await expect(page.getByRole('dialog').getByRole('combobox', { name: 'Add a value' }).locator('optgroup[label="Capacity"] option')).toHaveText(['Critical pace', 'D′', 'Critical power', 'W′', 'VDOT', 'Predicted 5 km', 'Predicted 10 km', 'Predicted half marathon', 'Predicted marathon']);
  });

  test('A pie of the parts of a sum when the rows hold no period', async ({ page }) => {
    await openWithFolder(page, await fitFiles(12, '2026-09-01'));
    await importAll(page);
    await page.goto('/statistics?rows=weekday&values=runs.count,distance.mean&col=runs.count,distance.mean');
    const chart = page.getByRole('region', { name: 'Runs · count, Distance · mean' });
    // No time to draw along: a pie, no other kind offered; a mean is not a part of a whole.
    await expect(chart.getByRole('img', { name: 'Runs · count' })).toContainText('12');
    await expect(chart).toContainText('Distance · mean: not parts of a whole, so not in a pie.');
    await page.getByRole('button', { name: /^Edit Runs · count/ }).click();
    await expect(page.getByRole('dialog').getByRole('group', { name: 'Rows' })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('radiogroup', { name: 'Chart as' })).toHaveCount(0);
  });

  test('A link of the former Analysis opens Compare', async ({ page }) => {
    await openWithFolder(page, await fitFiles(2, '2026-09-01'));
    await page.goto('/analysis?v=dist');
    await expect(page).toHaveURL(/\/compare\?v=dist/);
    // A link of the pivot from before Statistics opens there, with all it carries.
    await page.goto('/analysis?rows=month&values=runs.count');
    await expect(page).toHaveURL(/\/statistics\?rows=month&values=runs.count$/);
  });
});
