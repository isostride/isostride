import { expect, test } from '@playwright/test';
import { addField, addFromPicker, chooseMetrics, saveSegment, fitFiles, importAll, nav, openWithFolder } from './support';

test.describe('Analysis workspace', () => {
  test('Rule blocks compared, ranked and curved', async ({ page }) => {
    await openWithFolder(page, await fitFiles(12, '2026-05-01'));
    await importAll(page);
    // A link of the former Ask screen opens as a block here: the fastest 10 minutes since 1 March, carried by the link.
    await page.goto('/ask?kind=best&window=600s&from=2026-03-01');
    const fastest = page.locator('.item-chip', { hasText: 'Fastest 10 min · since 2026-03-01' });
    await expect(fastest).toHaveCount(1, { timeout: 30_000 });
    await expect(page).toHaveURL(/\/compare\?items=q/);
    // A second block, made in the one editor (New block… in the picker opens it on the Blocks screen):
    // whole runs since 1 March, each read by its maximum; then added here from the picker.
    await page.getByRole('button', { name: '+ Add segment or run' }).click();
    await page.getByRole('dialog', { name: 'Add segment or run' }).getByRole('link', { name: 'New segment…' }).click();
    const dialog = page.getByRole('dialog', { name: 'New segment' });
    // The runs first (the dates, a condition of the runs), then the segment: the whole run, each measure by its maximum.
    await addField(dialog, 'filter', 'Date');
    await dialog.getByRole('combobox', { name: 'Date' }).selectOption('custom');
    await dialog.getByLabel('From', { exact: true }).fill('2026-03-01');
    await dialog.getByRole('radio', { name: 'Whole run' }).click();
    await dialog.getByLabel('Value of each measure').selectOption('max');
    await expect(dialog.locator('.preview-count')).toContainText('12 efforts in 12 runs', { timeout: 30_000 });
    await saveSegment(dialog);
    await expect(page.getByRole('region', { name: 'Segments', exact: true }).getByRole('row', { name: /^Runs · since 2026-03-01 · maximum/ })).toBeVisible({ timeout: 30_000 });
    await page.goBack();
    await addFromPicker(page, 'Runs · since 2026-03-01 · maximum');
    const whole = page.locator('.item-chip', { hasText: 'Runs · since 2026-03-01 · maximum' });
    await expect(whole).toHaveCount(1, { timeout: 30_000 });

    // Pace and heart rate, chosen at the Y axis of Over time: one chart each, both blocks on them; no table of changes under them ("ok usun mi to wogole z dolu").
    await chooseMetrics(page, ['Pace', 'Heart rate']);
    await expect(page.getByRole('button', { name: 'Y axis: Pace (min/km), Heart rate (bpm)' })).toBeVisible();
    const hr = page.getByRole('img', { name: 'Over time · Heart rate (bpm)' });
    await expect(hr.locator('.trend-line')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByRole('table', { name: 'Changes' })).toHaveCount(0);

    // A click on a point opens its run, the segment selected.
    const clickPoint = async (chart: typeof hr) => {
      await chart.scrollIntoViewIfNeeded();
      const dot = (await chart.locator('circle[r="4.5"]').last().boundingBox())!;
      await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
      await expect(page.locator('.tooltip')).toContainText('Click to open the run');
      await page.mouse.click(dot.x + dot.width / 2, dot.y + dot.height / 2);
      await expect(page).toHaveURL(/\/run\?id=\d{8}-\d{6}&from=\d+&to=\d+/);
      await expect(page.locator('.range-stats h3')).toHaveText('Selection');
      await page.goBack();
      await expect(page.locator('.item-chip')).toHaveCount(2);
    };
    await clickPoint(hr);

    // The Over time chart is a widget: Pin in its corner puts it on the Dashboard, the same charts there ("Pin na kazdej karcie-widgecie").
    await page.getByRole('button', { name: /^Pin Over time · .+ to the dashboard$/ }).click();
    await expect(page.getByRole('button', { name: /^Pin Over time · / })).toHaveAttribute('aria-pressed', 'true');
    await nav(page, 'Dashboard');
    const widget = page.getByRole('region', { name: /^Over time · / });
    await expect(widget.getByRole('img', { name: 'Over time · Heart rate (bpm)' }).locator('.trend-line')).toHaveCount(2, { timeout: 30_000 });
    await page.goBack();
    await expect(page.locator('.item-chip')).toHaveCount(2);

    // The views are tabs over the chart, kept in the link: Over time first, then Distribution and Relation (no Trends, Efforts
    // or A/B: "zamiast trends, efforts a/b ... przelaczniki roznych wizualizacji"); one at a time.
    const tabs = page.getByRole('tablist', { name: 'Chart' });
    await expect(tabs.getByRole('tab')).toHaveText(['Over time', 'Distribution', 'Relation']);
    await expect(tabs.getByRole('tab', { name: 'Over time' })).toHaveAttribute('aria-selected', 'true');
    // What a point is, at the bottom left (Resolution), kept in the link: each run.
    await page.getByRole('button', { name: /^Resolution: / }).click();
    await page.getByRole('menuitemradio', { name: 'Each run' }).click();
    await expect(page).toHaveURL(/[?&]agg=run/);
    await expect(page.getByRole('button', { name: 'Resolution: Each run' })).toBeVisible();
    // A point opens its run with the stretch selected; the run's back link names the screen it was opened from and
    // returns to it as it was left.
    await hr.scrollIntoViewIfNeeded();
    const dot = (await hr.locator('circle[r="4.5"]').last().boundingBox())!;
    await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
    await expect(page.locator('.tooltip')).toContainText('1 run');
    await page.mouse.click(dot.x + dot.width / 2, dot.y + dot.height / 2);
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    await page.getByRole('link', { name: '← Compare' }).click();
    await expect(page).toHaveURL(/\/compare\?.*agg=run/);
    await expect(page.locator('.item-chip')).toHaveCount(2);
    // Relation: one metric against another, chosen at its axes (Over time's first two at first), swapped by a button.
    await tabs.getByRole('tab', { name: 'Relation' }).click();
    await expect(page).toHaveURL(/[?&]v=rel/);
    await expect(page.getByRole('button', { name: 'Y axis: Pace (min/km)' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'X axis: Heart rate (bpm)' })).toBeVisible();
    await page.getByRole('button', { name: 'Swap the axes' }).click();
    await expect(page.getByRole('button', { name: 'Y axis: Heart rate (bpm)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'X axis: Pace (min/km)' })).toBeVisible();
    await expect(page).toHaveURL(/[?&]ry=heartRate/);
    // Distribution: the metric at x, none at y (a histogram) or a second metric (a heatmap); its bins its resolution.
    await tabs.getByRole('tab', { name: 'Distribution' }).click();
    await expect(page).toHaveURL(/[?&]v=dist/);
    await expect(page.getByRole('button', { name: 'X axis: Pace (min/km)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Y axis: None' })).toBeVisible();
    await expect(page.locator('.dist-bar').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Y axis: None' }).click();
    await page.getByRole('menuitemradio', { name: 'Heart rate (bpm)' }).click();
    await expect(page).toHaveURL(/[?&]dy=heartRate/);
    await expect(page.locator('.heat-cell').first()).toBeVisible();
    await expect(page.locator('.dist-bar')).toHaveCount(0);
    await page.getByRole('button', { name: /^Y axis: Heart rate/ }).click();
    await page.getByRole('menuitemradio', { name: 'None' }).click();
    await page.getByRole('button', { name: 'Resolution: Auto' }).click();
    await page.getByRole('menuitemradio', { name: '20 bins' }).click();
    await expect(page).toHaveURL(/[?&]bins=20/);
    await expect(page.locator('.dist-bar').first()).toBeVisible();

    // Saved (scenario "Analysis saved and opened again"): named in the app, kept with its items and view;
    // Analysis opened from the menu is empty, and the saved analysis opens as it was.
    await page.getByRole('button', { name: 'Save analysis' }).click();
    const save = page.getByRole('dialog', { name: 'Save analysis' });
    await expect(save.getByLabel('Name of the analysis')).toHaveValue(/^Fastest 10 min · since 2026-03-01 \+ Runs · since 2026-03-01…$/);
    await save.getByLabel('Name of the analysis').fill('Spring check');
    await save.getByRole('button', { name: 'Save analysis' }).click();
    await expect(page).toHaveURL(/[?&]a=an-/);
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
    await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
    await page.locator('.sidebar').getByRole('link', { name: /Compare$/ }).click();
    // Empty, an analysis saved: the list of them, no tabs.
    await expect(tabs).toHaveCount(0);
    await expect(page.locator('.item-chip')).toHaveCount(0);
    // Listed on the empty screen, each row opening its analysis, with Edit ("jak zapisze to chce open oraz edit");
    // no list of them in the head as well ("nie ma chyba sensu").
    await expect(page.getByRole('combobox', { name: 'Saved analyses' })).toHaveCount(0);
    const saved = page.getByRole('region', { name: 'Your saved analyses' });
    // A table with a head ("jakis header ? kiepsko wyglada ta tabela"): the analysis, its segments and runs, when it was saved.
    await expect(saved.getByRole('columnheader')).toHaveText(['Analysis', 'Segments and runs', 'Saved', 'Edit']);
    await expect(saved.locator('tbody tr').getByRole('cell')).toHaveText(['Spring check', '2', /^\w{3} \d+, 2026$/, '']);
    await expect(saved.getByRole('button', { name: 'Delete Spring check' })).toHaveCount(0);
    // Edit renames it in place; Esc leaves it.
    await saved.getByRole('button', { name: 'Edit Spring check' }).click();
    await page.getByRole('dialog', { name: 'Edit Spring check' }).getByRole('textbox', { name: 'Name' }).fill('Spring check 2');
    await page.keyboard.press('Escape');
    await saved.getByRole('button', { name: 'Edit Spring check' }).click();
    await page.getByRole('dialog', { name: 'Edit Spring check' }).getByRole('textbox', { name: 'Name' }).fill('Spring review');
    await page.getByRole('dialog', { name: 'Edit Spring check' }).getByRole('button', { name: 'Save' }).click();
    await expect(saved.locator('tbody tr').getByRole('cell').first()).toHaveText('Spring review');
    await saved.getByRole('button', { name: 'Edit Spring review' }).click();
    await page.getByRole('dialog', { name: 'Edit Spring review' }).getByRole('textbox', { name: 'Name' }).fill('Spring check');
    await page.keyboard.press('Enter');
    await expect(saved.locator('tbody tr').getByRole('cell').first()).toHaveText('Spring check');
    // Opened by a click on its row.
    await saved.getByText('Spring check', { exact: true }).click();
    await expect(page.locator('.item-chip')).toHaveCount(2, { timeout: 30_000 });
    await expect(tabs.getByRole('tab', { name: 'Distribution' })).toHaveAttribute('aria-selected', 'true');

    // A saved analysis deleted from its editor in the list of the empty screen, once confirmed in the app.
    await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
    await page.locator('.sidebar').getByRole('link', { name: /Compare$/ }).click();
    await saved.getByRole('button', { name: 'Edit Spring check' }).click();
    await page.getByRole('dialog', { name: 'Edit Spring check' }).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog', { name: 'Delete this analysis?' }).getByRole('button', { name: 'Delete' }).click();
    await expect(saved).toHaveCount(0);
  });
});
