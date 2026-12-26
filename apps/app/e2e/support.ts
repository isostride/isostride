import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';
import { definitionFromRule, ruleOf } from '../../../packages/core/blocks';
import { FitWriter } from '../../../packages/core/demo/fit';
import { PL } from '../../../packages/core/i18n/pl';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const TEST_DATA = path.resolve(HERE, '../test_data/coros_fit_2026');

/**
 * Stands in for the folder picker: showDirectoryPicker returns a folder in the
 * browser's origin private file system, which supports the same handle API. The
 * permission methods the OPFS handles lack answer "granted", like a user who allows access.
 */
/**
 * The day the tests run on: the runs of the test folder end in November 2026, and the app reads its
 * windows (90 days of bests, 28 days of easy runs, the form today) from today. With the machine's own
 * date the tests would start to fail by themselves as the runs grow old (a review found).
 */
export const TEST_NOW = new Date('2026-11-26T12:00:00');

export async function fakeFolderPicker(page: Page, { wizard = false } = {}): Promise<void> {
  // The page's clock starts at TEST_NOW and runs on from there (its workers keep the machine's).
  await page.clock.install({ time: TEST_NOW });
  // The setup wizard opens by itself on a folder nothing was set in: the tests of the screens skip it,
  // as a runner would, unless they test it (a setup.json written in the folder, as Skip writes it).
  if (!wizard) {
    await page.addInitScript(async () => {
      // Once a tab: a test may take the file away later and reload.
      if (location.protocol.startsWith('http') && sessionStorage.getItem('setup-skip-written')) return;
      try {
        const data = await (await navigator.storage.getDirectory()).getDirectoryHandle('data', { create: true });
        const user = await (await data.getDirectoryHandle('.isostride', { create: true })).getDirectoryHandle('user', { create: true });
        try { await user.getFileHandle('setup.json'); } catch {
          const w = await (await user.getFileHandle('setup.json', { create: true })).createWritable();
          await w.write('{"state":"skipped","at":"2026-11-23T00:00:00.000Z"}');
          await w.close();
        }
        sessionStorage.setItem('setup-skip-written', '1');
      } catch { /* not the app's origin yet */ }
    });
  }
  await page.addInitScript(() => {
    const proto = (globalThis as any).FileSystemHandle?.prototype;
    if (proto) {
      proto.queryPermission ??= async () => 'granted';
      proto.requestPermission ??= async () => 'granted';
    }
    (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('data', { create: true });
  });
}

/** Copies FIT files into the fake data folder's fit/ (call after a first page load, on the app's origin). */
export async function putFitFiles(page: Page, files: string[]): Promise<void> {
  const payload = await Promise.all(files.map(async (f) => ({ name: f, b64: (await fs.readFile(path.join(TEST_DATA, f))).toString('base64') })));
  await page.evaluate(async (items) => {
    const root = await navigator.storage.getDirectory();
    const fit = await (await root.getDirectoryHandle('data', { create: true })).getDirectoryHandle('fit', { create: true });
    for (const { name, b64 } of items) {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const w = await (await fit.getFileHandle(name, { create: true })).createWritable();
      await w.write(bytes);
      await w.close();
    }
  }, payload);
}

/** A made-up run as a FIT file: laps of so many seconds at a speed, m/s, and a heart rate, eastwards from one place. */
export function madeRun(start: string, laps: { seconds: number; speed: number; hr: number }[]): Uint8Array {
  const seconds = laps.reduce((a, l) => a + l.seconds, 0), w = new FitWriter(new Date(start), 'Made-up Watch', seconds), degree = 2 ** 31 / 180;
  let t = 0, distance = 0;
  for (const l of laps) {
    const [from, before] = [t, distance];
    for (let k = 0; k < l.seconds; k++, t++, distance += l.speed) {
      w.record({
        t, lat: Math.round(50 * degree), lon: Math.round((10 + distance / 71_700) * degree), distance: Math.round(distance * 100), speed: Math.round(l.speed * 1000), heartRate: l.hr,
        altitude: 3000, temperature: 12, stride: { cadence: 85, fraction: 0, stance: 2500, oscillation: 800, ratio: 700, step: 11800, power: 250 },
      });
    }
    w.lap(from, t, distance - before);
  }
  return w.finish(seconds, distance, 12, false).fit as Uint8Array;
}

/** So many easy runs, five days apart, the last on 24 November 2026: the heart rate goes with the speed and falls over the weeks. */
export function madeHistory(count: number): Record<string, Uint8Array> {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => {
    const speed = 2.9 + 0.45 * ((i * 7) % 5) / 4, hr = Math.round(60 + 28 * speed - i * 0.3);
    return [`r${String(i).padStart(2, '0')}.fit`, madeRun(new Date(Date.UTC(2026, 10, 24 - 5 * (count - 1 - i), 7)).toISOString(), [{ seconds: 600, speed, hr }, { seconds: 600, speed: speed + 0.05, hr: hr + 2 }])];
  }));
}

/** Writes made-up FIT files into the fake data folder's fit/. */
export async function putRuns(page: Page, runs: Record<string, Uint8Array>): Promise<void> {
  await page.evaluate(async (items) => {
    const fit = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('data', { create: true })).getDirectoryHandle('fit', { create: true });
    for (const [name, b64] of items) {
      const w = await (await fit.getFileHandle(name, { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
  }, Object.entries(runs).map(([name, bytes]) => [name, Buffer.from(bytes).toString('base64')] as const));
}

/**
 * Opens the app on a folder with made-up runs and texts, and returns once their import is done to its end: the index has
 * the runs before their gear and loads are joined, and a test that went to another screen in between found them without.
 */
export async function openMade(page: Page, runs: Record<string, Uint8Array>, files: Record<string, unknown> = {}): Promise<void> {
  await fakeFolderPicker(page);
  await page.goto('/');
  await putRuns(page, runs);
  for (const [file, value] of Object.entries(files)) await putText(page, file, JSON.stringify(value));
  await chooseFolder(page);
  await expect.poll(async () => {
    const { files = {}, joined } = await readData(page, '.isostride/derived/manifest.json');
    return joined ? Object.keys(files).length : 0;
  }, { timeout: 60_000 }).toBe(Object.keys(runs).length);
}

/** A segment of the runner's own: every run, whole. */
export const WHOLE = { ...definitionFromRule('Whole runs', ruleOf({ type: 'run' })), id: 'b-whole' };

/** Another tab of the same browser, on the same folder. */
export async function secondTab(page: Page): Promise<Page> {
  const other = await page.context().newPage();
  await fakeFolderPicker(other);
  return other;
}

/** A JSON file of the fake data folder. */
export const readData = async (page: Page, file: string) => JSON.parse((await readText(page, file).catch(() => '')) || '{}');

/**
 * The export as the tests were written against it (the runs up to 20 Nov 2026): a run the runner
 * adds to the folder later is left out, so it does not change what the tests count.
 */
const isFixture = (name: string): boolean => {
  if (!name.endsWith('.fit')) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(name)) return name.slice(0, 10) <= '2026-11-20';
  const id = name.match(/^(\d{15,20})_/);
  return id ? BigInt(id[1]) <= 481897427972948672n : false;
};

export async function fitFiles(count: number, from = '2026-08-03'): Promise<string[]> {
  return (await fs.readdir(TEST_DATA)).filter((f) => isFixture(f) && f >= from).sort().slice(0, count);
}

/** Records a measurement for the model's metric conditions (reports/measures-e2e.json). */
export async function recordMeasure(name: string, value: number): Promise<void> {
  const file = path.resolve(HERE, '../reports/measures-e2e.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
  let all: Record<string, number> = {};
  try { all = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* first */ }
  all[name] = value;
  await fs.writeFile(file, JSON.stringify(all, null, 2));
}
/** Writes a text file into the fake data folder (path relative to it, e.g. .isostride/user/gear.json). */
export async function putText(page: Page, file: string, text: string): Promise<void> {
  await page.evaluate(async ({ file, text }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('data', { create: true });
    const parts = file.split('/');
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }, { file, text });
}

/**
 * Reads a text file of the fake data folder. A file being written (the app's write replaces it whole) is
 * not there for a moment, or replaced between being opened and read (NotReadableError): read again, up to a
 * second, rather than failing on that moment. `root`: another folder of the browser's storage (the demo's).
 */
export async function readText(page: Page, file: string, root = 'data'): Promise<string> {
  return page.evaluate(async ({ file, root }) => {
    const parts = file.split('/');
    for (let tries = 0; ; tries++) {
      try {
        let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(root);
        for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
        return await (await (await dir.getFileHandle(parts[parts.length - 1])).getFile()).text();
      } catch (e) {
        if (tries >= 20 || !['NotFoundError', 'NotReadableError'].includes((e as DOMException).name)) throw e;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
  }, { file, root });
}

/** Logs the name of every file the page (not the worker) opens, in window.__opened. */
export async function logOpenedFiles(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as any;
    w.__opened = [] as string[];
    const proto = (globalThis as any).FileSystemDirectoryHandle.prototype;
    const get = proto.getFileHandle;
    proto.getFileHandle = function (name: string, opts?: unknown) {
      w.__opened.push(name);
      return get.call(this, name, opts);
    };
  });
}

/**
 * Picks the folder on the Welcome screen, the setup's first step: the wizard goes on, and the tests of
 * the screens skip it as a runner may, then open Runs.
 */
export async function chooseFolder(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Choose data folder' }).click();
  await page.waitForURL(/\/setup$/);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
}

/** Opens the app with the fake picker, picks the folder and returns once the Runs screen shows. */
export async function openWithFolder(page: Page, files: string[]): Promise<void> {
  await fakeFolderPicker(page);
  await page.goto('/');
  await putFitFiles(page, files);
  await chooseFolder(page);
  await page.getByRole('heading', { name: 'Log' }).waitFor();
}

/** Opens the Data tab, the first of Settings: the folder, what it holds, its logs and the integrations. */
export async function openData(page: Page): Promise<void> {
  await nav(page, 'Settings');
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await page.getByLabel('What the folder holds').waitFor();
}

/**
 * Waits on the Data tab of Settings until the folder is imported: the app imports every file by
 * itself, so no job runs, no file waits and the files are read.
 */
export async function importDone(page: Page): Promise<void> {
  await openData(page);
  const facts = page.getByLabel('What the folder holds');
  await expect(async () => {
    await expect(page.locator('.folder-page .folder-progress')).toHaveCount(0);
    await expect(page.locator('.folder-new')).toHaveCount(0);
    await expect(facts).not.toContainText('FIT files read0');
  }).toPass({ timeout: 90_000 });
}

/** Waits until the folder is imported (it imports by itself), then returns to Runs. */
export async function importAll(page: Page): Promise<void> {
  await importDone(page);
  await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
  await page.getByRole('heading', { name: 'Log' }).waitFor();
}

/**
 * On a run: sets its chart in Settings, Screens, Run, Chart (each choice a radio by its name, or 'blocks on' /
 * 'blocks off' for the switch), then returns to the run as it was left.
 */
export async function setChart(page: Page, ...choices: string[]): Promise<void> {
  await nav(page, 'Settings');
  await page.getByRole('tab', { name: 'Screens', exact: true }).click();
  const card = page.getByRole('region', { name: 'Chart', exact: true });
  for (const c of choices) {
    if (c === 'blocks on' || c === 'blocks off') await card.getByRole('checkbox', { name: /Segments on the chart/ }).setChecked(c === 'blocks on');
    else await card.getByRole('radio', { name: c, exact: true }).click();
  }
  await page.goBack();
  await page.getByRole('img', { name: /^Run metrics · / }).waitFor();
}

/** Clicks a screen in the sidebar (its link's name starts with an icon); on a phone, under More when the bar has no tab of it. */
export async function nav(page: Page, name: string): Promise<void> {
  const link = page.locator('.sidebar').getByRole('link', { name: new RegExp(`${name.replace('/', '\\/')}$`) });
  const more = page.locator('.nav-more > button');
  await page.locator('.sidebar').waitFor();
  if (await more.isVisible() && !(await link.isVisible())) await more.click();
  await link.click();
}

/** The Segments tab of Comparisons (the segments moved into the comparisons). */
export async function toSegments(page: Page): Promise<void> {
  await nav(page, 'Comparisons');
  await page.getByRole('tab', { name: 'Segments' }).click();
  await page.waitForURL(/\/segments/);
}

/** May 2026 in one pair of shoes, June in another: Compare's series can split a segment's efforts by shoes. */
export const GEAR_MAY_JUNE = {
  gear: [
    { id: 'g1', name: 'Shoes May', type: 'shoes', from: '2026-05-01', to: '2026-05-31' },
    { id: 'g2', name: 'Shoes June', type: 'shoes', from: '2026-06-01', to: null },
  ],
};

/** Since 3 Aug 2026: one watch and a change of shoes on 1 Oct. */
export const GEAR_AUTUMN = {
  gear: [
    { id: 'g1', name: 'Shoes Summer', type: 'shoes', from: '2026-08-01', to: '2026-09-30' },
    { id: 'g2', name: 'Shoes Autumn', type: 'shoes', from: '2026-10-01', to: null },
  ],
};

/** A metric's row in an axis's menu of Compare, by its name ('Pace' for "Pace (min/km)"). */
const escaped = (s: string) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
const metricRow = (name: string) => new RegExp(`^${escaped(name)}( \\(.*\\))?$`);

/**
 * On Compare, Over time: the metrics at its Y axis, chosen in the axis's menu (a checkbox each, a chart each), by their names
 * ('Pace', 'Heart rate'); the others left as they are. The menu is closed again.
 */
export async function chooseMetrics(page: Page, names: string[]): Promise<void> {
  const button = page.locator('.axis-pick.y .axis-menu-button').first();
  await button.click();
  const list = page.locator('.axis-menu-list');
  for (const name of names) {
    // Checked once the link holds it (m=…): a click, then its state.
    const box = list.getByRole('checkbox', { name: metricRow(name) });
    if (!(await box.isChecked())) await box.click();
    await expect(box).toBeChecked();
  }
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
}

/** On Compare: opens a view, a tab of the tablist Chart over the card ('Over time', 'Distribution', 'Relation'). */
export async function compareView(page: Page, name: 'Over time' | 'Distribution' | 'Relation'): Promise<void> {
  const tab = page.getByRole('tablist', { name: 'Chart' }).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** On the Analysis screen, which opens empty: removes whatever a link put there, to start from no item. */
export async function clearAnalysis(page: Page): Promise<void> {
  await page.getByRole('heading', { name: 'Comparisons', level: 1 }).waitFor();
  const remove = page.locator('.item-chip').getByRole('button', { name: /^Remove / });
  while (await remove.count()) await remove.first().click();
}

/** Opens the picker of the Analysis screen: its list of blocks and runs (a block is made on the Blocks screen). */
export async function openPicker(page: Page) {
  await page.getByRole('button', { name: '+ Add segment or run' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add segment or run' });
  await dialog.waitFor();
  return dialog;
}

/** On the Analysis screen: takes from the picker the block (kept or suggested) or the run whose row starts with `name`. */
export async function addFromPicker(page: Page, name: RegExp | string): Promise<void> {
  const dialog = await openPicker(page);
  await dialog.locator('.palette-item', { hasText: name }).first().click();
}

/**
 * A data folder with FIT files and a gear register, imported, with one suggested block taken on
 * the Analysis screen (kept, and shown there); file opens by the page are logged (window.__opened).
 */
export async function setUpWithBlock(page: Page, { files = fitFiles(30, '2026-05-01'), gear = GEAR_MAY_JUNE, block = /^1\.6 km northeast/ as RegExp } = {}): Promise<void> {
  await fakeFolderPicker(page);
  await logOpenedFiles(page);
  await page.goto('/');
  await putFitFiles(page, await files);
  await putText(page, '.isostride/user/gear.json', JSON.stringify(gear));
  await chooseFolder(page);
  await page.getByRole('heading', { name: 'Log' }).waitFor();
  await importAll(page);
  await nav(page, 'Comparisons');
  await clearAnalysis(page);
  await addFromPicker(page, block);
  await page.locator('.item-chip').first().waitFor({ timeout: 30_000 });
}

/** On the Runs screen: the table of runs instead of the calendar (the choice is remembered). */
export async function showList(page: Page): Promise<void> {
  const list = page.getByRole('radio', { name: 'List' });
  if ((await list.getAttribute('aria-checked')) !== 'true') await list.click();
}

/** On the Runs screen: opens the n-th run of the table, the newest first. */
export async function openRun(page: Page, n = 0): Promise<void> {
  await showList(page);
  await page.locator('tr.row').nth(n).click();
}

/**
 * The room between a table's head (its background) and its first row, px: a row's highlight never
 * touches the head (it once overlapped the header; checked in every table).
 */
export async function headGap(table: Locator): Promise<number> {
  return table.evaluate((t) => {
    const th = t.querySelector('thead th')!;
    const td = t.querySelector('tbody tr td')!;
    const head = th.getBoundingClientRect().bottom - parseFloat(getComputedStyle(th).borderBottomWidth);
    return td.getBoundingClientRect().top - head;
  });
}

/**
 * In the segment editor (two steps: Runs, then Segment, each with its conditions): adds a condition by its name from the list of
 * its step, a filter of the runs or a condition of the segment. Its choice opens under the chips.
 */
export async function addField(scope: Locator, kind: 'filter' | 'condition', name: string): Promise<void> {
  const section = scope.getByRole('region', { name: kind === 'filter' ? 'Runs' : 'Segment', exact: true });
  await section.getByRole('button', { name: '+ Add a condition', exact: true }).click();
  await section.getByRole('group', { name: /conditions to add$/ }).getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\d+)?$`) }).click();
}

/** In the segment editor: saves it (Save at its foot, with the count and the name). */
export async function saveSegment(scope: Locator): Promise<void> {
  await scope.getByRole('button', { name: 'Save', exact: true }).click();
}

/** The English texts on the screen the Polish dictionary translates: a text that went round t(). */
export async function english(page: Page): Promise<string[]> {
  const shown = await page.evaluate(() => {
    const out: string[] = [];
    const seen = (e: Element) => e.checkVisibility() && !e.closest('nextjs-portal, .sr-only');
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? '').trim();
      if (text && n.parentElement && seen(n.parentElement)) out.push(text);
    }
    for (const e of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
      if (!seen(e)) continue;
      for (const a of ['aria-label', 'title', 'placeholder']) { const v = e.getAttribute(a)?.trim(); if (v) out.push(v); }
    }
    return out;
  });
  return [...new Set(shown.filter((s) => { const pl = PL[s]; return pl !== undefined && (typeof pl === 'string' ? pl : pl.other) !== s; }))];
}
