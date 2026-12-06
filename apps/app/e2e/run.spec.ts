import { expect, test, type Page } from '@playwright/test';
import { fitFiles, importAll, nav, openRun as openNth, openWithFolder, readText, showList, setChart } from './support';

/** Seconds of a clock: 12:30 or 1:05:00. */
const secs = (c: string) => c.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);

async function openRun(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWithFolder(page, await fitFiles(3, '2026-11-09'));
  await importAll(page);
  await showList(page);
  await page.locator('tr.row').first().click();
  const chart = page.getByRole('img', { name: /^Run metrics · / });
  await chart.waitFor();
  return chart;
}

/** The range the readout names, [from, to] s; null for the whole run. */
async function shown(page: Page): Promise<[number, number] | null> {
  const text = (await page.locator('.readout').textContent()) ?? '';
  const m = text.match(/^([\d:]+)–([\d:]+) of/);
  return m ? [secs(m[1]), secs(m[2])] : null;
}

test.describe('Run chart', () => {
  test('Distribution and relation of the metrics', async ({ page }) => {
    // The chart's kind ("dodaj mozliwosc zmiany wykresu ... 1. distribution ... 2. zaleznosc metryki od metryki"): each metric's
    // histogram in its band; one metric against another, each bin its mean ± SD; both in the link, kept by a reload.
    await openRun(page);
    const kinds = page.getByRole('radiogroup', { name: 'Chart' });
    await kinds.getByRole('radio', { name: 'Distribution' }).click();
    const dist = page.getByRole('img', { name: /^Distribution · / });
    await expect(dist.locator('.dist-band')).toHaveCount(4);
    expect(await dist.locator('.dist-bar').count()).toBeGreaterThan(10);
    await expect.poll(() => new URL(page.url()).searchParams.get('c')).toBe('dist');
    await kinds.getByRole('radio', { name: 'Relation' }).click();
    // The two metrics shown first, the first on y ("przy wybranych 2 metrykach wykres x-y automatycznie je wybiera"); only a swap.
    const rel = page.getByRole('img', { name: 'Pace against Heart rate' });
    await expect(rel).toBeVisible();
    expect(await rel.locator('.rel-bin').count()).toBeGreaterThan(2);
    await page.getByRole('button', { name: 'Swap the axes' }).click();
    await expect(page.getByRole('img', { name: 'Heart rate against Pace' })).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('c')).toBe('rel~speed~heartRate');
    await page.reload();
    await expect(page.getByRole('img', { name: 'Heart rate against Pace' })).toBeVisible();
    await page.getByRole('radiogroup', { name: 'Chart' }).getByRole('radio', { name: 'Over the run' }).click();
    await expect(page.getByRole('img', { name: /^Run metrics · / })).toBeVisible();
  });

  test('Laps of a run one by one', async ({ page }) => {
    // The runner's "brakuje mozliwosci porownywania lapow w biegu", "ok zrob b": a fourth kind, a bar a lap in each metric's band,
    // the work laps in colour and the jogs between greyed out, a line through the work laps with how the metric moved.
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWithFolder(page, await fitFiles(16, '2026-03-02'));
    await importAll(page);
    // The workout of 29 March: 5 min + 25 min + 2 × 3 min, with the jogs between.
    await openNth(page, 1);
    await page.getByRole('img', { name: /^Run metrics · / }).waitFor();
    const lapRows = page.getByRole('table', { name: 'Laps' }).locator('tbody tr');
    const lapCount = await lapRows.count();
    expect(lapCount).toBeGreaterThan(3);
    await page.getByRole('radiogroup', { name: 'Chart' }).getByRole('radio', { name: 'Laps' }).click();
    const chart = page.getByRole('img', { name: /^Laps · / });
    await expect(chart.locator('.laps-band')).toHaveCount(4);
    // A bar a lap in a band; some of them work, some not.
    const paceBars = chart.locator('.laps-band[data-metric="speed"] .lap-bar-v');
    await expect(paceBars).toHaveCount(lapCount);
    expect(await chart.locator('.laps-band[data-metric="speed"] .lap-bar-v.work').count()).toBeGreaterThan(1);
    expect(await chart.locator('.laps-band[data-metric="speed"] .lap-bar-v:not(.work)').count()).toBeGreaterThan(0);
    // The heart rate's fall over a minute of rest after a rep: none here, the lap after the last rep a stub of 12 s (unit tests).
    await expect(chart.locator('.laps-recovery')).toHaveCount(0);
    // Pointed at, a lap tells its values; clicked, it is selected, as from the list.
    const second = paceBars.nth(1).locator('rect');
    await second.hover();
    await expect(page.locator('.run-laps .tooltip')).toContainText('Lap 2');
    await expect(page.locator('.run-laps .tooltip')).toContainText('Pace');
    await second.click();
    await expect(lapRows.nth(1)).toHaveAttribute('aria-selected', 'true');
    // Of the selection, as the other kinds ("ostatni wykres nie respekture selection"): the lap selected alone, its pace the
    // watch's, as in the list ("wartosc powinny byc takie same").
    await expect(paceBars).toHaveCount(1);
    await expect(paceBars.first()).toHaveAttribute('data-lap', '2');
    await expect(paceBars.first().locator('text')).toHaveText((await lapRows.nth(1).locator('.lap-pace .tnum').textContent())!);
    // Each lap by its end ("w interwalach wazne nie jest srednie tetno tylko tetno z ostatnich 30 sekund"): its last 30 s, in the
    // link; the statistics of the selection with its end beside its mean.
    await page.locator('.run-laps').getByRole('radio', { name: 'End', exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('c')).toBe('laps~end');
    await paceBars.first().locator('rect').hover();
    await expect(page.locator('.run-laps .tooltip')).toContainText('Heart rate at the end');
    await expect(page.getByRole('table', { name: 'Statistics' }).getByRole('columnheader', { name: 'End', exact: true })).toBeVisible();
    await expect(page.locator('.end-cell[data-metric="heartRate"]')).toHaveText(/^\d+ bpm$/);
    // In the link, kept by a reload.
    await page.reload();
    await expect(page.getByRole('img', { name: /^Laps · / })).toBeVisible();
    await expect(page.locator('.run-laps').getByRole('radio', { name: 'End', exact: true })).toHaveAttribute('aria-checked', 'true');
  });

  test('Selection by values', async ({ page }) => {
    // The top line of the heart rate's band dragged down (the runner's "przesuwania linii poziomowej, gora i dol, tak aby przyciac
    // selection ... nie w osi x tylko y"): the moments under it kept, lit on the chart, their statistics, the range in the link.
    const chart = await openRun(page);
    const hit = page.locator('.y-handle[data-metric="heartRate"][data-edge="top"] .y-hit');
    const b = (await hit.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 25, { steps: 5 });
    await page.mouse.up();
    const chip = page.locator('.value-range');
    await expect(chip).toHaveText(/^HR: ≤ \d+ bpm ×$/);
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    expect(await page.locator('.run-kept-bar').count()).toBeGreaterThan(0);
    // Clear selection shows for a selection by values too.
    await expect(page.locator('.clear-corner')).toBeVisible();
    expect(await page.locator('.route-kept').count()).toBeGreaterThan(0);
    await expect.poll(() => new URL(page.url()).searchParams.get('y')).toMatch(/^heartRate~~\d+(\.\d+)?$/);
    // Fewer minutes than the whole run, each within the range: the highest heart rate kept not above it.
    const max = Number((await chip.textContent())!.match(/\d+/)![0]);
    await expect(page.getByRole('table', { name: 'Statistics' }).getByRole('row', { name: /^Heart rate/ })).toBeVisible();
    const kept = await page.locator('.stat-cell[data-metric="heartRate"][data-stat="max"]').textContent();
    expect(Number(kept!.match(/\d+/)![0])).toBeLessThanOrEqual(max);
    // A stretch selected on the chart still selects, within the range; × takes the range off.
    const c = (await chart.boundingBox())!;
    await page.mouse.move(c.x + c.width * 0.4, c.y + c.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width * 0.6, c.y + c.height * 0.5, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.clear-corner')).toBeVisible();
    // The stretch a chip of its own, as the ranges are ("tak samo pokazuj selection czasowe ... jako tabletka").
    await expect(page.locator('.time-range')).toHaveText(/^\d+:\d\d–\d+:\d\d ×$/);
    // × takes the range off, the stretch stays; Clear selection takes off both.
    await chip.click();
    await expect(chip).toHaveCount(0);
    await expect(page.locator('.run-kept-bar')).toHaveCount(0);
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    await page.locator('.clear-corner').click();
    await expect(page.locator('.range-stats h3')).toHaveText('Whole run');
    await expect(page.locator('.clear-corner')).toHaveCount(0);
    // A zone clicked at the left of its band selects its range ("gdy klikne na zakres ktory jest pokazany po lewej stronie
    // wykresu to automatycznie tworzy sie selekcja"); clicked again, it is taken off.
    const zones = page.locator('.zone-pick[data-metric="heartRate"]');
    await zones.nth(0).locator('.zone-pick-rail').first().click();
    await expect(chip).toHaveCount(1);
    await expect(zones.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    // A second zone picked too ("dzieki temu moge zaznaczyc kilka"): both kept, one chip for the metric; each dropped by its own click.
    await zones.nth(1).locator('.zone-pick-rail').first().click();
    await expect(zones.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(zones.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(chip).toHaveCount(1);
    await zones.nth(0).locator('.zone-pick-rail').first().click();
    await expect(zones.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(zones.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await zones.nth(1).locator('.zone-pick-rail').first().click();
    await expect(chip).toHaveCount(0);
    // The rail at the right picks the same zone ("po prawej strony tak samo").
    await zones.nth(1).locator('.zone-pick-rail.right').click();
    await expect(zones.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await zones.nth(1).locator('.zone-pick-rail.right').click();
    await expect(chip).toHaveCount(0);
    // A stretch's chip takes the stretch off.
    await page.locator('.lap-bar').nth(1).click();
    await page.locator('.time-range').click();
    await expect(page.locator('.time-range')).toHaveCount(0);
    await expect(page.locator('.range-stats h3')).toHaveText('Whole run');
    // A metric taken off the chart takes its range with it ("odznaczenie metryki powinno czyscic selekcje na tej metryce").
    await zones.nth(1).locator('.zone-pick-rail').first().click();
    await expect(chip).toHaveCount(1);
    const picker = page.getByRole('group', { name: 'Metrics shown' });
    await picker.getByRole('button', { name: 'Heart rate' }).click();
    await expect(chip).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.get('y')).toBeNull();
    await picker.getByRole('button', { name: 'Heart rate' }).click();
    await expect(chip).toHaveCount(0);
    // One metric stays on the chart at least ("chce aby na wykresie byla zawsze przynajmniej jedna"): the last one cannot be turned off.
    for (const name of ['Heart rate', 'Cadence', 'Ground contact time']) await picker.getByRole('button', { name, exact: true }).click();
    await expect(picker.getByRole('button', { name: 'Pace', exact: true })).toBeDisabled();
    await expect(chart.locator('.run-line')).toHaveCount(1);
  });

  test('Run left right after a change', async ({ page }) => {
    // The next screen slow to load (its prefetch too): the link of the run, written a quarter of a second
    // after the change, does not keep the browser on the run.
    await page.route((url) => url.pathname.startsWith('/settings'), async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await openRun(page);
    await page.getByRole('group', { name: 'Scale shown' }).getByRole('button', { name: /^Heart rate/ }).click();
    await nav(page, 'Settings');
    await expect(page.getByRole('tab', { name: 'Look & feel', exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/settings/);
    // Back on the run: the view as it was left.
    await page.goBack();
    await expect(page.getByRole('group', { name: 'Scale shown' }).getByRole('button', { pressed: true })).toContainText('Heart rate');
  });
  test('Run tagged from its screen', async ({ page }) => {
    await openRun(page);
    // What can be done with the run, one group apart from the chips that say what it is ("te grupy przyciskow zlewaja
    // sie z iiny mi: i to nie tylko w wersji mobile").
    const actions = page.locator('.run-head').getByRole('group', { name: 'Actions' });
    await expect(actions.getByRole('button', { name: 'Tags and note' })).toBeVisible();
    await expect(actions.getByRole('link', { name: 'Compare this run' })).toBeVisible();
    await expect(actions.getByRole('button', { name: 'D′ balance' })).toBeVisible();
    await expect(actions.locator('.chip')).toHaveCount(0);
    await page.getByRole('button', { name: 'Tags and note' }).click();
    const editor = page.getByRole('dialog', { name: /^Edit / });
    await editor.getByLabel('Type').selectOption('tempo');
    await editor.getByLabel('Note').fill('Windy on the way back');
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor).toHaveCount(0);
    const head = page.locator('.run-head');
    await expect(head.locator('.run-tag')).toHaveText(['tempo']);
    await expect(head.locator('.run-note')).toContainText('Windy on the way back');
    const id = new URL(page.url()).searchParams.get('id')!;
    expect(JSON.parse(await readText(page, '.isostride/user/run-tags.json')).tags[id]).toEqual({ workoutType: 'tempo', note: 'Windy on the way back' });
    // Opened again: the editor holds them.
    await page.getByRole('button', { name: 'Tags and note' }).click();
    await expect(editor.getByLabel('Type')).toHaveValue('tempo');
  });

  test('Metrics laid over one chart, zoomed in and out', async ({ page }) => {
    const chart = await openRun(page);
    // Four metrics by default, one line each, laid over one chart.
    await expect(chart.locator('.run-line')).toHaveCount(4);
    await expect(chart).toHaveAccessibleName('Run metrics · Pace, Heart rate, Cadence, Ground contact time');
    // The tooltip lists the value of every line under the pointer.
    const box = (await chart.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    const card = page.locator('.cursor-card');
    for (const name of ['Pace', 'Heart rate', 'Cadence', 'Ground contact time']) await expect(card).toContainText(name);
    await expect(card).toContainText(/\d:\d\d \/km/);
    await expect(card).toContainText(/\d+ bpm/);
    // Focusing heart rate: its scale at the left, its line on top.
    const scale = page.getByRole('group', { name: 'Scale shown' });
    await expect(scale.getByRole('button', { pressed: true })).toContainText('Pace');
    await scale.getByRole('button', { name: /^Heart rate/ }).click();
    await expect(scale.getByRole('button', { pressed: true })).toContainText('Heart rate');
    await expect(chart.locator('.run-line').last()).toHaveAttribute('data-metric', 'heartRate');
    // By default each line in its own band, top to bottom, its name in the gutter; overlaid, they share the height.
    // No chart menu any more ("przycisk chart w runs ... czy ma sens jeszcze"): how every chart draws is set in
    // Settings, Display, with no link to it from the run ("usun link do settings z runa"); the metrics stay above the chart.
    await expect(page.getByRole('button', { name: 'Chart', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Chart settings' })).toHaveCount(0);
    await expect(chart.locator('.band-name')).toHaveText(['Pace', 'HR', 'Cadence', 'GCT']);
    const tops = await chart.locator('.band-name rect').evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('y'))));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    // Settings, Charts (scenario "Chart settings in Settings"): overlaid, the lines share the height; back to bands.
    await setChart(page, 'Overlaid');
    await expect(chart.locator('.band-name')).toHaveCount(0);
    await expect(chart.locator('.run-scale').first()).toHaveText(/^\d{2,3}$/); // heart rate's scale, focused
    await setChart(page, 'Bands');
    await expect(chart.locator('.band-name')).toHaveCount(4);
    // Smooth (the default) draws the rolling mean; Raw the 10 s windows.
    const smoothPath = await chart.locator('.run-line').first().getAttribute('d');
    await setChart(page, 'Raw');
    await expect.poll(() => chart.locator('.run-line').first().getAttribute('d')).not.toBe(smoothPath);
    await setChart(page, 'Smooth');
    await expect.poll(() => chart.locator('.run-line').first().getAttribute('d')).toBe(smoothPath);
    // A fifth metric waits until one of the four is turned off; it takes the free colour.
    const picker = page.getByRole('group', { name: 'Metrics shown' });
    const off = picker.getByRole('button', { pressed: false }).first();
    await expect(off).toBeDisabled();
    const fifth = (await off.textContent())!;
    await picker.getByRole('button', { name: 'Cadence' }).click();
    await expect(chart.locator('.run-line')).toHaveCount(3);
    await picker.getByRole('button', { name: fifth, exact: true }).click();
    await expect(chart.locator('.run-line')).toHaveCount(4);
    await expect(chart).toHaveAccessibleName(new RegExp(`· Pace, Heart rate, ${fifth}, Ground contact time$`));

    // A lap as the selection (scenario "Lap chosen as the selection"): its bar over the chart, a double click.
    const lapBars = page.getByRole('group', { name: 'Laps' }).getByRole('button');
    const lapRows = page.getByRole('table', { name: 'Laps' }).locator('tbody tr');
    const lapCount = await lapRows.count();
    await expect(lapBars).toHaveCount(lapCount);
    await expect(lapBars.first()).toHaveAccessibleName(/^Lap 1 · \d+\.\d\d km · \d+:\d\d$/);
    // Clear selection: at the card's top right, on the line of the metrics; there only while a stretch is selected.
    const clearSelection = () => page.locator('.run-board').getByRole('button', { name: 'Clear selection' }).click();
    // Its bar: the chart zooms to the lap, the bar and the row are marked.
    await lapBars.first().click();
    await expect(lapBars.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(lapRows.nth(0)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.readout')).toContainText(/ of /);
    await clearSelection();
    await expect(page.locator('.readout')).toContainText(/^Whole run · /);
    // A double click inside the last lap.
    const lastBar = (await lapBars.last().boundingBox())!;
    const plotBox = (await chart.boundingBox())!;
    await page.mouse.dblclick(lastBar.x + Math.min(4, lastBar.width / 2), plotBox.y + 60);
    await expect(lapRows.nth(lapCount - 1)).toHaveAttribute('aria-selected', 'true');
    await clearSelection();
    // The second lap: the statistics are the lap's, its time in their head.
    await lapBars.nth(1).click();
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    await expect(lapRows.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.sel-figures [data-figure="time"] dd')).toHaveText((await lapRows.nth(1).locator('td').nth(2).textContent())!);
    // The selection widget filled (scenario "Selection widget filled"): the key figures of the lap and
    // the time in zones of heart rate (default zones), its shares adding up to 100 %.
    // The left panel holds the figures set in Settings, Screens (all of the run's, the head's moved there: "chce aby wszystko bylo
    // na dole"); a selection's laps and share, not the run's load.
    for (const f of ['distance', 'moving', 'time', 'pace', 'heartRate', 'elevation', 'hrDrift', 'laps', 'share']) await expect(page.locator(`.sel-figures [data-figure="${f}"] dd`)).not.toHaveText('');
    await expect(page.locator('.sel-figures [data-figure="load"], .sel-figures [data-figure="form"]')).toHaveCount(0);
    await expect(page.locator('.sel-figures [data-figure="laps"] dd')).toHaveText(`2 of ${lapCount}`);
    await expect(page.locator('.sel-figures [data-figure="share"] dd')).toHaveText(/^\d+ %$/);
    const hrZones = page.getByRole('table', { name: 'Statistics' }).getByRole('row', { name: /^Heart rate/ }).locator('.zone-bar');
    const pcts = ((await hrZones.getAttribute('aria-label'))!.match(/\d+ %/g) ?? []).map((x) => parseInt(x));
    expect(Math.abs(pcts.reduce((a, b) => a + b, 0) - 100)).toBeLessThanOrEqual(3);
    await clearSelection();
    await expect(lapRows.nth(1)).toHaveAttribute('aria-selected', 'false');

    // Zoom (scenario "Run chart zoomed in and out").
    await expect(page.locator('.readout')).toContainText(/^Whole run · /);
    await expect(page.locator('.range-stats h3')).toHaveText('Whole run');

    // Select a stretch: the chart and the map zoom to it at once, its statistics show.
    const route = page.getByRole('img', { name: 'Route' });
    const wholeZoom = Number(await route.getAttribute('data-zoom'));
    await expect(route.locator('.route-range')).toHaveCount(0);
    const area = (await chart.boundingBox())!;
    await page.mouse.move(area.x + area.width * 0.4, area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width * 0.6, area.y + area.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    await expect(page.locator('.readout')).toContainText(/ of /);
    // The chart stays where it was as the stretch is selected: Clear selection stands at the card's top right, on the metrics' line, beside Pin.
    await expect(page.locator('.run-board').getByRole('button', { name: 'Clear selection' })).toBeVisible();
    await expect.poll(async () => Math.round((await chart.boundingBox())!.y)).toBe(Math.round(area.y));
    const sel = (await shown(page))!;
    const span = sel[1] - sel[0];
    // The map zooms in with the chart, to the stretch shown (scenario "Map zoomed with the chart").
    await expect(route.locator('.route-range')).toHaveCount(1);
    expect(Number(await route.getAttribute('data-zoom'))).toBeGreaterThan(wholeZoom);
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    
    const stats = page.getByRole('table', { name: 'Statistics' });
    // A row for each metric shown, min, avg, max and the trend in columns ("wiersz to metryka").
    const metricRows = stats.locator('tbody th[scope="row"]');
    await expect(metricRows).toHaveText(['Pace', 'Heart rate', fifth, 'Ground contact time']);
    await expect(stats.getByRole('columnheader')).toHaveText(['Metric', 'Min', 'Avg', 'Max', 'End', 'Trend /10 min', 'Zones']);
    await expect(stats.getByRole('row', { name: /^Pace/ })).toContainText(/\d:\d\d \/km.*\d:\d\d \/km.*\d:\d\d \/km/);
    await expect(stats.getByRole('row', { name: /^Heart rate/ })).toContainText(/\d+ bpm.*\d+ bpm.*\d+ bpm/);
    // Turning a metric off removes its row; on again, it comes back.
    await picker.getByRole('button', { name: 'Heart rate' }).click();
    await expect(metricRows).toHaveCount(3);
    await picker.getByRole('button', { name: 'Heart rate' }).click();
    await expect(metricRows).toHaveCount(4);

    // Everything at once on a 1440 × 900 screen (scenario "Run screen fits one screen"): no scrolling;
    // the map on the right of the chart; the statistics under them across the width, the bar to
    // make a block in their head, covering nothing.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
    const map = (await page.getByRole('img', { name: 'Route' }).boundingBox())!;
    const table = (await page.locator('.range-stats').boundingBox())!;
    const laps = (await page.getByRole('table', { name: 'Laps' }).boundingBox())!;
    const plot = (await chart.boundingBox())!;
    expect(map.x).toBeGreaterThan(plot.x + plot.width);
    expect(table.y).toBeGreaterThan(Math.max(plot.y + plot.height, map.y + map.height));
    expect(table.width).toBeGreaterThan(plot.width + map.width);
    for (const b of [map, table, laps, plot]) expect(b.y + Math.min(b.height, 60)).toBeLessThanOrEqual(900);
    expect(table.y + table.height).toBeLessThanOrEqual(900);
    // The selection is told once: in the statistics widget, not over the chart nor in the menu.
    await expect(page.getByText(/^Selected min /)).toHaveCount(0);
    // Min, max and average marked for the metric whose scale shows (scenario "Chart smoothed, marked and
    // trended"); pointing at the Max of heart rate lights its point; the selection's trend and Pa:HR.
    await expect(chart.locator('.mark-avg')).toHaveCount(1);
    await expect(chart.locator('.mark-min')).toHaveCount(1);
    await expect(chart.locator('.mark-max')).toHaveCount(1);
    await page.locator('.stat-cell[data-metric="heartRate"][data-stat="max"]').hover();
    await expect(chart.locator('.mark-max.mark-hot')).toHaveCount(1);
    // The points lie on the line they mark, smoothed and raw.
    const marksOnLine = () => chart.evaluate((svg) => {
      const key = svg.querySelector('.mark-max')!.parentElement!.getAttribute('data-metric');
      const path = svg.querySelector(`.run-line[data-metric="${key}"]`) as SVGPathElement;
      return ['.mark-min circle', '.mark-max circle'].map((sel) => {
        const c = svg.querySelector(sel) as SVGCircleElement;
        return path.isPointInStroke(new DOMPoint(c.cx.baseVal.value, c.cy.baseVal.value));
      });
    });
    expect(await marksOnLine()).toEqual([true, true]);
    await page.mouse.move(0, 0);
    await setChart(page, 'Raw');
    await expect.poll(marksOnLine).toEqual([true, true]);
    await setChart(page, 'Smooth');
    await page.locator('.stat-cell[data-metric="heartRate"][data-stat="max"]').hover();
    await expect(chart.locator('.mark-max text')).toHaveText(/^max \d+ bpm$/);
    // Every label of a lowest or highest value inside the chart, none cut by its top (one at the top of its band goes under its point).
    const cbox = (await chart.boundingBox())!;
    for (const t of await chart.locator('.mark-max text, .mark-min text').all()) expect((await t.boundingBox())!.y).toBeGreaterThanOrEqual(cbox.y);
    await expect(stats.getByRole('row', { name: /^Heart rate/ }).locator('.trend-cell')).toHaveText(/^[+−]\d+ bpm$/);
    // Its value, with an ⓘ when the stretch is uneven (its pace varied: the drift says little there).
    await expect(page.locator('.sel-figures [data-figure="hrDrift"] dd')).toHaveText(/^[+−]\d+\.\d %(ⓘ)?$/);
    await page.mouse.move(0, 0);
    // The statistics' head holds the stretch's chip (× takes it off) and Compare similar, which leads to Compare (Clear selection is at the top right of the chart).
    await expect(page.locator('.range-stats').getByRole('button')).toHaveCount(1);
    await expect(page.locator('.range-stats').getByRole('button', { name: /^Remove the selected stretch / })).toBeVisible();
    await expect(page.locator('.range-stats').getByRole('link', { name: 'Compare similar' })).toHaveAttribute('href', /^\/compare\?similar=/);
    await expect(page.locator('.run-board').getByRole('button', { name: 'Clear selection' })).toBeVisible();

    // The wheel zooms around the point under the pointer (no + and − buttons): a notch out doubles the
    // range shown, a notch in halves it back; the overview's window grows and shrinks with it.
    await expect(page.getByRole('button', { name: 'Zoom in' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zoom out' })).toHaveCount(0);
    const overview = page.getByRole('img', { name: /^Overview of the whole run/ });
    const windowWidth = async () => (await overview.locator('.overview-window').boundingBox())!.width;
    const w0 = await windowWidth();
    const mid = (await chart.boundingBox())!;
    await page.mouse.move(mid.x + mid.width * 0.5, mid.y + mid.height / 2);
    await page.mouse.wheel(0, 100);
    await expect.poll(async () => { const o = await shown(page); return o ? o[1] - o[0] : 0; }).toBeGreaterThan(span * 1.5);
    const out = (await shown(page))!;
    expect(Math.abs(out[1] - out[0] - 2 * span)).toBeLessThanOrEqual(2);
    // The range shown is the selection ("tak zmerguj"): the statistics are those of what the wheel shows.
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');
    const clockOf = (v: number) => { const r = Math.round(v); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
    await expect(page.locator('.range-stats .range-span')).toHaveText(`${clockOf(out[0])}–${clockOf(out[1])}`);
    expect(await windowWidth()).toBeGreaterThan(w0 * 1.8);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => { const o = await shown(page); return o ? o[1] - o[0] : 0; }).toBeLessThan(span * 1.5);
    const back = (await shown(page))!;
    expect(Math.abs(back[1] - back[0] - span)).toBeLessThanOrEqual(2);
    expect(Math.abs((await windowWidth()) - w0)).toBeLessThanOrEqual(2);
    // A notch of a few pixels (a mouse wheel on macOS) zooms too; so does the wheel over the overview.
    const width = async () => { const o = await shown(page); return o ? o[1] - o[0] : Infinity; };
    await page.mouse.wheel(0, -4);
    await expect.poll(width).toBeLessThan(span * 0.9);
    const ovBox = (await overview.boundingBox())!;
    await page.mouse.move(ovBox.x + ovBox.width / 2, ovBox.y + ovBox.height / 2);
    const narrow = await width();
    await page.mouse.wheel(0, 100);
    await expect.poll(width).toBeGreaterThan(narrow * 1.5);
    // No zoom buttons: the ✕ of the selection goes back to the whole run.
    await expect(page.getByRole('button', { name: 'Zoom to selection' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Whole run', exact: true })).toHaveCount(0);
    const cur = (await shown(page))!;
    expect(cur).not.toBeNull();
    // The time axis follows the range shown.
    const first = secs((await chart.locator('.run-tick').first().textContent())!);
    expect(first).toBeGreaterThanOrEqual(cur[0]);
    expect(first).toBeLessThanOrEqual(cur[1]);

    // Dragging the overview's window moves the range shown and the selection with it (its length kept);
    // dragging elsewhere selects a new stretch.
    const selected = page.locator('.range-stats .range-span');
    const length = page.locator('.sel-figures [data-figure="time"] dd');
    const before = await selected.textContent();
    const lengthBefore = await length.textContent();
    const ov = (await overview.locator('.overview-window').boundingBox())!;
    await page.mouse.move(ov.x + ov.width / 2, ov.y + ov.height / 2);
    await page.mouse.down();
    await page.mouse.move(ov.x + ov.width / 2 - 60, ov.y + ov.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(selected).not.toHaveText(before!);
    await expect(length).toHaveText(lengthBefore!);
    const moved = (await shown(page))!;
    expect(moved[0]).toBeLessThan(cur[0]);
    expect(Math.abs(moved[1] - moved[0] - (cur[1] - cur[0]))).toBeLessThanOrEqual(2);
    const strip = (await overview.boundingBox())!;
    await page.mouse.move(strip.x + strip.width * 0.85, strip.y + strip.height / 2);
    await page.mouse.down();
    await page.mouse.move(strip.x + strip.width * 0.97, strip.y + strip.height / 2, { steps: 5 });
    await page.mouse.up();
    const fresh = (await shown(page))!;
    expect(fresh[0]).toBeGreaterThan(moved[1]);
    await expect(page.locator('.range-stats h3')).toHaveText('Selection');

    // Closing the selection shows the whole run.
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await expect(page.locator('.readout')).toContainText(/^Whole run · /);
    await expect(page.locator('.range-stats h3')).toHaveText('Whole run');
    await expect(route).toHaveAttribute('data-zoom', String(wholeZoom));
    await expect(route.locator('.route-range')).toHaveCount(0);

    // A pinch (a wheel with Ctrl held) zooms around the pointer too; the keyboard shows the whole run again.
    await page.mouse.move(area.x + area.width * 0.5, area.y + area.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -200);
    await page.keyboard.up('Control');
    await expect(page.locator('.readout')).toContainText(/ of /);
    await page.getByRole('group', { name: /^Run chart/ }).focus();
    await page.keyboard.press('0');
    await expect(page.locator('.readout')).toContainText(/^Whole run · /);

    // The map zoomed and panned by hand (scenario "Chart follows the map"): the chart shows the range of
    // time of the route in view, and the map is not snapped back.
    const startBox = (await route.locator('.route-start').boundingBox())!;
    await page.mouse.move(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100);
    await expect(page.locator('.readout')).toContainText(/ of /);
    const nearStart = (await shown(page))!;
    expect(nearStart[0]).toBeLessThan(120);
    // Even zoomed in as far as the map goes, the chart's two edges are points of the route in view.
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, -10);
    await expect.poll(async () => Number(await route.getAttribute('data-zoom'))).toBeGreaterThan(wholeZoom + 1.5);
    const plotNow = (await chart.boundingBox())!;
    for (const fx of [0.01, 0.99]) {
      await page.mouse.move(plotNow.x + 70 + (plotNow.width - 85) * fx, plotNow.y + plotNow.height / 2);
      const at = await route.evaluate((svg) => { const m = [...svg.querySelectorAll('circle')].find((c) => c.getAttribute('r') === '6' && c.getAttribute('stroke') === 'var(--text)')!; return [Number(m.getAttribute('cx')), Number(m.getAttribute('cy'))]; });
      for (const v of at) { expect(v).toBeGreaterThanOrEqual(-2); expect(v).toBeLessThanOrEqual(322); }
    }
    const z1 = await route.getAttribute('data-zoom');
    expect(Number(z1)).toBeGreaterThan(wholeZoom);
    await page.waitForTimeout(300);
    await expect(route).toHaveAttribute('data-zoom', z1!);
    const mapBox = (await route.boundingBox())!;
    await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(mapBox.x + mapBox.width / 2 - 90, mapBox.y + mapBox.height / 2 - 90, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => JSON.stringify(await shown(page))).not.toBe(JSON.stringify(nearStart));
    await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 100);
    await expect(page.locator('.readout')).toContainText(/^Whole run · /);
    // Moved by hand, the map offers Fit route, which hands it back to the chart.
    const fit = page.getByRole('button', { name: 'Fit route' });
    await expect(fit).toBeVisible();
    // Over the map, at its top right: Expand in the corner, as on the chart ("w pamie daj powieksz tak samo ... po prawej
    // stronie"), Fit route under it, neither on the other.
    const [mb, eb, fb] = [(await route.boundingBox())!, (await page.getByRole('button', { name: 'Expand map' }).boundingBox())!, (await fit.boundingBox())!];
    expect(eb.y - mb.y).toBeLessThan(20);
    expect(mb.x + mb.width - (eb.x + eb.width)).toBeLessThan(20);
    expect(fb.y).toBeGreaterThanOrEqual(eb.y + eb.height);
    expect(mb.x + mb.width - (fb.x + fb.width)).toBeLessThan(20);
    await fit.click();
    await expect(fit).toHaveCount(0);
    await expect(route).toHaveAttribute('data-zoom', wholeZoom.toFixed(2));

    // The x axis by distance (scenario "Chart by distance"): km at round steps, the time under each;
    // by time, a clock with the distance under each tick.
    await expect(chart.locator('.run-tick').first()).toHaveText(/^\d+:\d\d$/);
    await expect(chart.locator('.run-tick-sub').nth(1)).toHaveText(/^\d+(\.\d+)? km$/);
    await setChart(page, 'Distance');
    await expect(chart.locator('.run-tick').first()).toHaveText(/^\d+(\.\d+)? km$/);
    await expect(chart.locator('.run-tick-sub').nth(1)).toHaveText(/^\d+:\d\d$/);
    const kms = (await chart.locator('.run-tick').allTextContents()).map((k) => parseFloat(k));
    expect(kms.length).toBeGreaterThanOrEqual(3);
    expect(new Set(kms.slice(1).map((k, i) => Math.round((k - kms[i]) * 1000))).size).toBe(1);
    await setChart(page, 'Time');
    await expect(chart.locator('.run-tick').first()).toHaveText(/^\d+:\d\d$/);

    // Zones (scenario "Zones set and coloured"): the zones the same at any fitness typed in Settings, kept
    // in the folder; those that change with it (heart rate, pace) are measurements in the Log, shown in
    // Settings as they are today. Back on the run, its band striped by them, the tooltip names the zone.
    // With no settings saved, the default zones stripe heart rate and pace (cadence is off by now).
    for (const m of ['heartRate', 'speed']) await expect(chart.locator(`.zone-stripe[data-metric="${m}"]`).first()).toBeVisible();
    await nav(page, 'Settings');
    await page.getByRole('tab', { name: 'Metrics' }).click();
    await expect(page.getByText(/^These are the default zones/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: /^Heart rate/ })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: /^Pace/ })).toHaveCount(0);
    await expect(page.getByLabel('Heart rate zones').locator('.zone-chip')).toHaveText(['Z1 < 114', 'Z2 114–133', 'Z3 133–152', 'Z4 152–171', 'Z5 ≥ 171']);
    await expect(page.getByRole('link', { name: 'New measurement: Heart rate zones' })).toHaveAttribute('href', /^\/\?day=\d{4}-\d\d-\d\d&add=zones%3AheartRate$/);
    await expect(page.getByRole('complementary', { name: 'Measured in the Log' }).getByRole('link', { name: 'Add a measurement' })).toBeVisible();
    await page.getByRole('textbox', { name: /^Cadence/ }).fill('170, fast');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await page.getByRole('textbox', { name: /^Cadence/ }).fill('');
    // The running form's defaults too (ground contact and vertical oscillation, the bands of Garmin's running dynamics).
    await expect(page.getByRole('textbox', { name: /^Ground contact time/ })).toHaveValue('218, 249, 278, 309');
    await page.getByRole('textbox', { name: /^Ground contact time/ }).fill('');
    await page.getByRole('textbox', { name: /^Vertical oscillation/ }).fill('');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/^These are the default zones/)).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText('Saved');
    // Only the zones entered are kept, with those of the Log as they were (the file also holds the performance model).
    expect(JSON.parse(await readText(page, '.isostride/user/settings.json')).zones).toEqual({ heartRate: [114, 133, 152, 171], speed: [360, 315, 285, 255] });
    await page.goBack();
    await chart.waitFor();
    await expect(chart.locator('.zone-stripe[data-metric="heartRate"]').first()).toBeVisible();
    // Green to red: Z1 green, through yellow and orange, Z5 red ("chce aby byly od czerwongo do zielonego").
    const fills = await chart.locator('.zone-stripe[data-metric="heartRate"]').evaluateAll((gs) => gs.map((g) => [g.getAttribute('data-zone'), g.querySelector('rect')!.getAttribute('fill')]));
    expect(fills.length).toBeGreaterThan(1);
    for (const [z, fill] of fills) expect(fill).toBe(`var(--heat-${z})`);
    await expect(chart.locator('.zone-name').first()).toHaveText(/^Z[1-5]$/);
    const again = (await chart.boundingBox())!;
    await page.mouse.move(again.x + again.width * 0.5, again.y + again.height / 2);
    await expect(page.locator('.cursor-card')).toContainText(/\d+ bpm Z[1-5]/);

    // The view kept in the link and remembered for the run (scenario "Run view survives a reload").
    await page.getByRole('group', { name: 'Laps' }).getByRole('button').nth(1).click();
    await setChart(page, 'Overlaid', 'Distance');
    await page.getByRole('group', { name: 'Scale shown' }).getByRole('button', { name: /^Heart rate/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('f')).toBe('heartRate');
    const link = new URL(page.url()).searchParams;
    expect([link.get('l'), link.get('x'), link.get('s')]).toEqual(['overlay', 'distance', 'smooth']);
    expect(Number(link.get('to'))).toBeGreaterThan(Number(link.get('from')));
    expect(link.get('m')!.split(',')).toHaveLength(4);
    const range = await page.locator('.range-stats .range-span').textContent();
    const sameView = async () => {
      await chart.waitFor();
      await expect(page.locator('.range-stats .range-span')).toHaveText(range!);
      await expect(page.getByRole('group', { name: 'Laps' }).getByRole('button', { name: /^Lap 2 / })).toHaveAttribute('aria-pressed', 'true');
      await expect(chart.locator('.band-name')).toHaveCount(0); // overlaid
      await expect(chart.locator('.run-tick').first()).toHaveText(/km$/); // by distance
      await expect(page.getByRole('group', { name: 'Scale shown' }).getByRole('button', { pressed: true })).toContainText('Heart rate');
    };
    await page.reload();
    await sameView();
    // Opened again from the list, with nothing but its id in the link: afresh, no selection, lap or scale
    // from before ("przy otwarciu runa ... chce abys wyczyscil poprzednie parametry"); the chart's settings stay.
    await nav(page, 'Log');
    await showList(page);
    await page.locator('tr.row').first().click();
    await chart.waitFor();
    await expect(page.locator('.range-stats h3')).toHaveText('Whole run');
    await expect(page.getByRole('group', { name: 'Laps' }).getByRole('button', { pressed: true })).toHaveCount(0);
    await expect(chart.locator('.band-name')).toHaveCount(0); // still overlaid, as Settings say
    // Back through the history: the view its link holds.
    await page.goBack();
    await page.goBack();
    await sameView();

    // The map made large (scenario "Route coloured by a metric"): the route coloured by the metric whose
    // scale shows (heart rate by now), another chosen beside it; by the zones of Settings or six steps of this run, green to red, with their ranges and shares; Esc closes it.
    await page.getByRole('button', { name: 'Expand map' }).click();
    const big = page.getByRole('dialog', { name: 'Map of the run' });
    const by = big.getByRole('radiogroup', { name: 'Colour the route by' });
    await expect(by.getByRole('radio', { checked: true })).toHaveText('Heart rate');
    const legend = big.getByRole('list', { name: 'Colours of heart rate' }).getByRole('listitem');
    // By the zones of Settings first: Z5 (red) to Z1 (green), each with its range and share of the run.
    await expect(big.getByRole('radiogroup', { name: 'Colours by' }).getByRole('radio', { checked: true })).toHaveText('Zones from Settings');
    await expect(legend).toHaveCount(5);
    await expect(legend.first()).toHaveText(/^Z5≥ \d+ bpm\s*\d+ %$/);
    await expect(legend.last()).toHaveText(/^Z1< \d+ bpm\s*\d+ %$/);
    const zoneShares = (await legend.locator('.route-share').allTextContents()).map((t) => parseInt(t, 10));
    expect(Math.abs(zoneShares.reduce((a, b) => a + b, 0) - 100)).toBeLessThanOrEqual(3);
    // By this run: six colours, two greens to two reds, each holding about a sixth of the run (an empty one left out).
    await big.getByRole('radio', { name: 'This run' }).click();
    expect(await legend.count()).toBeGreaterThanOrEqual(5);
    expect(await legend.count()).toBeLessThanOrEqual(6);
    await expect(legend.first()).toHaveText(/^\d+ bpm – \d+ bpm\s*\d+ %$/);
    const shares = (await legend.locator('.route-share').allTextContents()).map((t) => parseInt(t, 10));
    expect(Math.max(...shares)).toBeLessThanOrEqual(40);
    const colours = () => big.locator('.route-part').evaluateAll((ps) => new Set(ps.map((p) => p.getAttribute('data-color'))).size);
    expect(await colours()).toBeGreaterThanOrEqual(3);
    await expect(big.getByLabel('Heart rate of the run')).toContainText(/Lowest\d+ bpm/);
    await by.getByRole('radio', { name: 'Pace', exact: true }).click();
    // Pace keeps its zones (they are the Log's, not cleared in Settings): they may be chosen; this run's colours shown.
    await expect(big.getByRole('radio', { name: 'Zones from Settings' })).toBeEnabled();
    await big.getByRole('radio', { name: 'This run' }).click();
    await expect(big.getByRole('list', { name: 'Colours of pace' }).getByRole('listitem').first()).toHaveText(/^\d:\d\d \/km – \d:\d\d \/km\s*\d+ %$/);
    // Green slow, red fast: the first row of the legend (red) is the fastest pace.
    const strongest = (await big.getByRole('list', { name: 'Colours of pace' }).getByRole('listitem').first().textContent())!;
    const lightest = (await big.getByRole('list', { name: 'Colours of pace' }).getByRole('listitem').last().textContent())!;
    expect(secs(strongest.split(' /km')[0])).toBeLessThan(secs(lightest.split(' /km')[0]));
    // Pointing at the route gives the value there; + and − zoom the large map, Fit shows the whole route again.
    const bigRoute = big.getByRole('img', { name: 'Route' });
    const part = (await big.locator('.route-part').nth(3).boundingBox())!;
    await page.mouse.move(part.x + part.width / 2, part.y + part.height / 2);
    await expect(big.locator('.route-tip')).toContainText(/^Pace \d+:\d\d \/kmat \d+:\d\d$/);
    const z0 = Number(await bigRoute.getAttribute('data-zoom'));
    await big.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => Number(await bigRoute.getAttribute('data-zoom'))).toBeCloseTo(z0 + 1, 5);
    await big.getByRole('button', { name: 'Zoom out' }).click();
    await big.getByRole('button', { name: 'Zoom out' }).click();
    await expect.poll(async () => Number(await bigRoute.getAttribute('data-zoom'))).toBeCloseTo(z0 - 1, 5);
    await big.getByRole('button', { name: 'Fit' }).click();
    await expect.poll(async () => Number(await bigRoute.getAttribute('data-zoom'))).toBeCloseTo(z0, 5);
    await page.keyboard.press('Escape');
    await expect(big).toHaveCount(0);
  });
});

test.describe('Back to the previous screen', () => {
  test('Run chart expanded to the whole screen', async ({ page }) => {
    // The runner's "na telfonie kiepsko to wylada.. moze pokazuj wykresy w aspekcie rozyntoalnym? fullscreen?": Expand at the
    // chart's right corner, named and made as the map's ("nazwij expand", "tak samo jak w mapie", "w rogu wykresu ... a nie nad mapa").
    const chart = await openRun(page);
    const expand = page.getByRole('button', { name: 'Expand chart' });
    // Its arrows alone, its name told to a screen reader ("zostaw strzalki ... usun tekst expand").
    await expect(expand).toHaveText('');
    const [button, plot, map] = await Promise.all([expand.boundingBox(), page.locator('.run-plot').boundingBox(), page.locator('.map-expand').boundingBox()]);
    // Over the chart, at its right edge; not over the map beside it.
    expect(button!.x + button!.width).toBeLessThanOrEqual(plot!.x + plot!.width + 1);
    expect(button!.x + button!.width).toBeGreaterThan(plot!.x + plot!.width - 40);
    expect(button!.y + button!.height).toBeLessThanOrEqual(plot!.y + 1);
    expect(button!.x + button!.width).toBeLessThan(map!.x);
    // As the map's and Pin's: a square of their size, its icon in their ink ("zobacz ikone pina do dashboardu").
    const look = (l: ReturnType<Page['locator']>) => l.evaluate((b) => { const c = getComputedStyle(b); return [c.width, c.height, c.color]; });
    expect(await look(expand)).toEqual(await look(page.locator('.map-expand')));
    // Each metric in a lane of its own, top to bottom, none over another.
    const lanes = await chart.locator('.run-lane').evaluateAll((rs) => rs.map((r) => [Number(r.getAttribute('y')), Number(r.getAttribute('height'))]));
    expect(lanes).toHaveLength(4);
    for (let i = 1; i < lanes.length; i++) expect(lanes[i][0]).toBeGreaterThanOrEqual(lanes[i - 1][0] + lanes[i - 1][1]);
    // Expanded: the chart alone on the whole screen, with the run's name and the way back; the plot as wide as the screen allows.
    const before = (await chart.boundingBox())!.width;
    await expand.click();
    const dialog = page.getByRole('dialog', { name: 'Run chart, expanded' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img', { name: /^Run metrics · / })).toBeVisible();
    // Its statistics under it ("w trybie pelnoekranowym wykresu runa .. nie ma statstyk... dodaj je na dole"), the whole of it on the screen.
    const fullStats = dialog.getByRole('region', { name: 'Statistics' });
    await expect(fullStats).toBeVisible();
    await expect(fullStats.locator('[data-figure="distance"] dd')).toHaveText(/\d/);
    await expect.poll(() => dialog.evaluate((d) => d.scrollHeight - d.clientHeight)).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await chart.boundingBox())!.width).toBeGreaterThan(before + 200);
    expect((await dialog.boundingBox())!.width).toBeGreaterThan(1400);
    // A range chosen there stays chosen when it is closed: it is the same chart.
    await dialog.locator('.lap-bar').first().click();
    await expect(dialog.getByRole('button', { name: 'Whole run' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Exit full screen' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await shown(page)).not.toBeNull();
    // Esc closes it too.
    await expand.click();
    await expect(dialog).toBeVisible();
    // Tab stays inside it; closed, the focus is back on Expand.
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(expand).toBeFocused();
  });

  test('Back to what was shown before the run', async ({ page }) => {
    await openWithFolder(page, await fitFiles(3, '2026-11-09'));
    await importAll(page);
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    const openFromPalette = async (n: number) => {
      await page.keyboard.press('ControlOrMeta+k');
      await palette.locator('.cmdk-item.group-runs').nth(n).click();
      await expect(palette).toHaveCount(0);
    };
    // From Runs: back to Runs.
    await showList(page);
    await page.locator('tr.row').nth(0).click();
    await expect(page.getByRole('link', { name: '← Log' })).toBeVisible();
    const a = page.url();
    // A run by its id: the screen adds its view to the link a moment after it opens, so the whole link is no match.
    const runOf = (url: string) => new RegExp(`[?&]id=${new URL(url).searchParams.get('id')}(&|$)`);
    // From that run to another (⌘K): back to the first run, named by its date, as the back arrow goes.
    await openFromPalette(1);
    await expect(page).not.toHaveURL(runOf(a));
    const toRun = page.getByRole('link', { name: /^← Run of / });
    await expect(toRun).toBeVisible();
    await toRun.click();
    await expect(page).toHaveURL(runOf(a));
    await expect(page.getByRole('link', { name: '← Log' })).toBeVisible();
    // From the Dashboard: back to the Dashboard, not to Runs.
    await page.locator('.sidebar').getByRole('link', { name: /Dashboard$/ }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await openFromPalette(0);
    await page.getByRole('link', { name: '← Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
