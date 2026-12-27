import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { measure, report } from '../../../packages/core/motion';
import { runner } from '../tests/integration/motion/runner';
import { english, fakeFolderPicker, fitFiles, importAll, nav, openWithFolder, putText, readData, readText, secondTab } from './support';

/**
 * The Motion screen on analyses put into the folder: a runner made of numbers over a test picture, so that neither the
 * networks nor a graphics card is needed. An analysis from the video on is in motion-networks.spec.ts.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url)), VIDEO = path.join(HERE, '../tests/fixtures/motion.webm');
const FRAMES = 63, LONG = 'Screenrecorder_20261201_182233_stadium_lap_two.mp4';

/** An analysis as the app keeps it. */
function made(id: string, name: string, over: { fileName?: string; goesOver?: boolean; recordedAt?: string; depth?: boolean; fps?: number; frames?: number; cadence?: number } = {}) {
  const { fps = 30, frames = FRAMES } = over, width = 1920, height = 1080, heightCm = 178, poses = runner({ fps, seconds: frames / fps, bounce: 8, ...(over.cadence && { spm: over.cadence }) });
  if (over.goesOver) poses.forEach((p, i) => { if (i >= 32) p.x = p.x.map(x => x + 700); });
  const options = { heightCm, side: 'auto', view: 'side', step: 1, depth: !!over.depth, strobe: false, from: 0, to: null } as const;
  const found = report(poses, width, height, heightCm, measure(poses, width, height, options)), { run, evaluation } = found;
  return {
    analysis: { id, fileName: over.fileName ?? 'motion.webm', options, report: found, poses, video: { width, height, codec: 'vp9', fps, seconds: FRAMES / 30 } },
    summary: {
      id, name, createdAt: Date.UTC(2026, 10, 1, 8), recordedAt: over.recordedAt ?? null, seconds: run.analysis_duration_s, score: evaluation.overall_score, grade: evaluation.grade,
      cadence: run.cadence_spm, contactMs: run.avg_ground_contact_ms, bounceCm: run.vertical_oscillation_cm, leanDegrees: run.avg_trunk_lean, aheadCm: run.avg_overstride_cm,
      slowMotion: false, view: run.camera_view, heightCm, hasVideo: false, video: null as string | null, bytes: 0,
    },
  };
}

async function keep(page: Page, kept: { summary: ReturnType<typeof made>['summary']; analysis?: object }, video = false): Promise<void> {
  const dir = `.isostride/motion/${kept.summary.id}`;
  if (kept.analysis) await putText(page, `${dir}/analysis.json`, JSON.stringify(kept.analysis));
  if (video) {
    await page.evaluate(async ({ dir, b64 }) => {
      let at = await (await navigator.storage.getDirectory()).getDirectoryHandle('data', { create: true });
      for (const p of dir.split('/')) at = await at.getDirectoryHandle(p, { create: true });
      const w = await (await at.getFileHandle('video.webm', { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
      await w.close();
    }, { dir, b64: (await fs.readFile(VIDEO)).toString('base64') });
  }
  await putText(page, `${dir}/summary.json`, JSON.stringify({ ...kept.summary, ...(video && { hasVideo: true, video: 'video.webm' }) }));
}

const frame = async (page: Page) => Number((await page.locator('.motion .time').innerText()).match(/(?:frame|klatka) (\d+)/)![1]);
async function openOne(page: Page, id = 'one'): Promise<void> {
  await page.goto(`/motion?id=${id}`);
  await expect.poll(() => page.evaluate(() => (document.querySelector('.scene video') as HTMLVideoElement | null)?.readyState ?? 0)).toBeGreaterThanOrEqual(2);
  await page.locator('.plot path').first().waitFor();
}
async function start(page: Page): Promise<void> {
  await openWithFolder(page, await fitFiles(1));
}
const problems: string[] = [];
test.beforeEach(({ page }) => { problems.length = 0; page.on('pageerror', e => problems.push(e.message)); });
test.afterEach(() => { expect(problems).toEqual([]); });

test.describe('Motion on its screen', () => {
  test('Motion is a screen of the app, by its menu and its palette', async ({ page }) => {
    await start(page);
    await nav(page, 'Motion');
    await page.waitForURL(/\/motion$/);
    await expect(page.getByRole('heading', { name: 'Choose a video of a run' })).toBeVisible();
    await expect(page.locator('.sidebar a[href="/motion"]')).toContainText('Your technique, from a video');
    await keep(page, made('one', 'morning run'), true);
    await keep(page, made('two', 'evening run'));
    await page.reload();
    await expect(page.locator('.motion .entry')).toHaveCount(2);
    await expect(page.locator('.sidebar a[href="/motion"]')).toContainText('2 videos analysed');
    await nav(page, 'Log');
    await page.getByRole('heading', { level: 1, name: 'Log' }).waitFor();
    await page.keyboard.press('ControlOrMeta+k');
    await page.locator('.cmdk input').fill('Motion');
    await page.getByRole('option', { name: /^Motion/ }).first().click();
    await page.waitForURL(/\/motion$/);
    await page.locator('.motion .entry', { hasText: 'morning run' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('morning run');
    await page.goBack();
    await expect(page.locator('.motion .entry')).toHaveCount(2);
  });

  test('A height or a length out of its limits is told, and why nothing can be started', async ({ page }) => {
    await start(page);
    await page.goto('/motion?view=new');
    await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
    const analyse = page.getByRole('button', { name: 'Analyse', exact: true }), height = page.getByLabel('Height');
    for (const [value, wrong] of [['1.78', true], ['99', true], ['231', true], ['178', false]] as const) {
      await height.fill(value);
      await expect(analyse).toBeEnabled({ enabled: !wrong });
      await expect(page.locator('.motion form').getByText('from 100 to 230')).toHaveCount(wrong ? 1 : 0);
    }
  });

  test('The ranges and weights of the score are set in Settings, and the analyses made are scored again by them', async ({ page }) => {
    const read = async (file: string) => JSON.parse((await readText(page, file).catch(() => '')) || '{}');
    const own = async () => (await read('.isostride/user/motion.json')).score as Record<string, number> | undefined;
    await start(page);
    const one = made('one', 'morning run');
    await keep(page, one, true);
    await page.goto('/settings?tab=motion');
    const card = page.getByRole('region', { name: 'The score of the technique' });
    await expect(card).toContainText(/all \d+ at their defaults/);
    await expect(card.getByRole('button', { name: 'Defaults' })).toHaveCount(0);
    await card.getByText('Show the ranges and weights').click();
    const from = card.getByLabel('Cadence, from'), to = card.getByLabel('Cadence, to');
    await expect(from).toHaveAttribute('placeholder', '170');
    // A range that ends below its start is told, and not written
    await from.fill('210');
    await expect(card.getByRole('alert')).toContainText('Cadence (120–240 steps/min)');
    await expect(from).toHaveAttribute('aria-invalid', 'true');
    await expect(card.getByRole('button', { name: 'Score the analyses made again' })).toBeDisabled();
    expect(await own()).toBeUndefined();
    await to.fill('220');
    await expect(card.getByRole('alert')).toHaveCount(0);
    await card.getByRole('group', { name: 'Cadence' }).getByLabel(/weight$/).fill('10');
    await expect(card).toContainText(/3 of \d+ set by you/);
    await expect.poll(own).toEqual({ 'cadence.from': 210, 'cadence.to': 220, 'weight.Cadence': 10 });
    // An analysis made keeps its score until asked
    expect((await read('.isostride/motion/one/summary.json')).score).toBe(one.summary.score);
    await card.getByRole('button', { name: 'Score the analyses made again' }).click();
    await expect(card.getByRole('status')).toHaveText('1 analysis scored again');
    const after = (await read('.isostride/motion/one/summary.json')).score as number;
    expect(after).toBeLessThan(one.summary.score! - 5);
    await openOne(page);
    await expect(page.locator('.motion .score')).toContainText(String(Math.round(after)));
    const detail = page.locator('.motion section', { has: page.getByRole('heading', { name: 'The score in detail' }) }).last();
    await expect(detail).toContainText('Scored by your own ranges and weights');
    // Back at the defaults, it has the score it had
    await detail.getByRole('link', { name: 'Settings › Motion' }).click();
    await card.getByRole('button', { name: 'Defaults' }).click();
    await expect.poll(async () => await own() ?? {}).toEqual({});
    await card.getByRole('button', { name: 'Score the analyses made again' }).click();
    await expect(card.getByRole('status')).toHaveText('1 analysis scored again');
    expect((await read('.isostride/motion/one/summary.json')).score).toBe(one.summary.score);
    await openOne(page);
    await expect(detail).toBeVisible();
    await expect(detail).not.toContainText('Scored by your own');
  });

  test('Set in Settings, the height, the frames and the networks are what a new analysis starts from', async ({ page }) => {
    const file = '.isostride/user/motion.json', kept = async () => JSON.parse((await readText(page, file).catch(() => '')) || '{}') as Record<string, unknown>;
    await start(page);
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Motion', exact: true }).click();
    const tab = page.getByRole('region', { name: 'Motion', exact: true }), height = tab.getByLabel('Height'), saved = tab.locator('span[role=status]');
    // Out of its limits it is not written
    await height.fill('17');
    await expect(saved).toHaveText('The marked values are not saved, the others are.');
    expect(await kept()).toEqual({});
    await height.fill('178');
    await tab.getByLabel('Certainty of the detector').fill('20');
    await tab.getByRole('group', { name: 'Frames' }).getByRole('button', { name: 'Every 2nd' }).click();
    await expect(saved).toHaveText('Saved');
    await expect.poll(kept).toMatchObject({ heightCm: 178, side: 'auto', view: 'auto', step: 2, personSure: 0.2, depth: false, strobe: false });
    await expect(tab.getByRole('listitem')).toHaveCount(3);
    await expect(tab.getByRole('button', { name: 'Remove the networks' })).toBeDisabled();

    // Another tab of Settings and a reload keep it, and a new analysis has it
    await page.reload();
    await expect(height).toHaveValue('178');
    await page.goto('/motion?view=new');
    const form = page.locator('.motion form'), keepThese = form.getByRole('button', { name: 'Save in Settings' });
    await expect(form.getByLabel('Height')).toHaveValue('178');
    await expect(form.getByRole('button', { name: 'Every 2nd' })).toHaveAttribute('aria-pressed', 'true');
    // Another height is of this analysis alone, until it is kept
    await expect(keepThese).toBeDisabled();
    await form.getByLabel('Height').fill('165');
    await expect(keepThese).toBeEnabled();
    expect((await kept()).heightCm).toBe(178);
    await keepThese.click();
    await expect.poll(async () => (await kept()).heightCm).toBe(165);
    await expect(keepThese).toBeDisabled();
    await form.getByRole('link', { name: 'Settings › Motion' }).click();
    await expect(height).toHaveValue('165');
  });

  test('A refused value in Settings changes nothing, and what is set in two tabs is all kept', async ({ page, context }) => {
    const kept = async () => JSON.parse((await readText(page, '.isostride/user/motion.json').catch(() => '')) || '{}') as { heightCm?: number; score?: Record<string, number> };
    await start(page);
    await page.goto('/settings?tab=motion');
    await page.getByText('Show the ranges and weights').click();
    const bounce = page.getByLabel('Vertical oscillation, to');
    await bounce.fill('10');
    await expect.poll(async () => (await kept()).score).toEqual({ 'bounce.to': 10 });
    // Typed key by key, 9 could be used on the way to 95
    for (const again of [false, true]) {
      if (again) await page.getByLabel('Height').focus();
      await bounce.press('ControlOrMeta+a');
      await bounce.pressSequentially('95', { delay: 150 });
      await expect(page.locator('.settings-note')).toContainText('The marked values are not saved');
      await expect.poll(async () => (await kept()).score).toEqual({ 'bounce.to': 10 });
    }
    // The rest is saved beside it
    await page.getByLabel('Cadence, from').fill('175');
    await expect.poll(async () => (await kept()).score).toEqual({ 'bounce.to': 10, 'cadence.from': 175 });

    const other = await context.newPage();
    await other.goto('/settings?tab=motion');
    await expect(other.getByLabel('Height')).toBeVisible();
    await page.getByLabel('Cadence, to').fill('190');
    await expect.poll(async () => (await kept()).score).toMatchObject({ 'cadence.to': 190 });
    await other.getByLabel('Height').fill('181');
    await expect.poll(kept).toMatchObject({ heightCm: 181, score: { 'bounce.to': 10, 'cadence.from': 175, 'cadence.to': 190 } });
    await other.close();
  });

  test('A refused value typed after the field was emptied, or below zero, leaves the one before', async ({ page }) => {
    const FILE = '.isostride/user/motion.json', value = { heightCm: 181, score: { 'shin.from': -12 } };
    await start(page);
    await putText(page, FILE, JSON.stringify(value));
    await page.goto('/settings?tab=motion');
    await page.getByText('Show the ranges and weights').click();
    for (const [label, keys] of [['Height', '1785'], ['Tibia angle @ contact, from', '-35']]) {
      const field = page.getByLabel(label);
      await field.focus();
      await field.press('ControlOrMeta+a');
      if (label === 'Height') await field.press('Delete');
      await field.pressSequentially(keys, { delay: 60 });
      await expect(page.locator('.settings-note')).toContainText('The marked values are not saved');
      await field.press('Tab');
      await expect.poll(() => readData(page, FILE)).toMatchObject(value);
    }
    // Emptied and left so, it is empty
    await page.reload();
    await page.getByLabel('Height').fill('');
    await page.getByLabel('Height').press('Tab');
    await expect.poll(async () => (await readData(page, FILE)).heightCm ?? null).toBeNull();
  });

  test('In a tab left open an untouched field takes nothing back, and analyses are scored by what is set now', async ({ page }) => {
    const summary = () => readData(page, '.isostride/motion/one/summary.json');
    await start(page);
    await keep(page, made('one', 'morning run', { recordedAt: '2026-11-10T07:10:00.000Z' }), true);
    await openOne(page);
    const other = await secondTab(page);
    await openOne(other);
    const press = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click();
    for (const p of [page, other]) await press(p, 'Change the day of the recording');
    await other.locator('input[type=date]').fill('2026-11-12');
    await press(other, 'Save');
    await expect(other.getByRole('dialog')).toHaveCount(0);
    const { recordedAt } = await summary();
    expect(recordedAt).toContain('2026-11-12');
    await press(page, 'Save');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await summary()).recordedAt).toBe(recordedAt);

    for (const p of [page, other]) await press(p, 'Rename');
    await other.locator('input.name').fill('10 x 400 m, rep 3');
    await other.keyboard.press('Enter');
    await expect.poll(async () => (await summary()).name).toBe('10 x 400 m, rep 3');
    await page.locator('input.name').blur();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('10 x 400 m, rep 3');
    expect((await summary()).name).toBe('10 x 400 m, rep 3');

    for (const p of [page, other]) await p.goto('/settings?tab=motion');
    await page.getByRole('button', { name: 'Score the analyses made again' }).waitFor();
    await other.getByText('Show the ranges and weights').click();
    await other.getByLabel('Cadence, from').fill('195');
    await other.getByLabel('Cadence, to').fill('205');
    const score = { 'cadence.from': 195, 'cadence.to': 205 };
    await expect.poll(async () => (await readData(page, '.isostride/user/motion.json')).score).toEqual(score);
    await press(page, 'Score the analyses made again');
    await expect(page.locator('.models-status')).toHaveText('1 analysis scored again');
    expect((await readData(page, '.isostride/motion/one/analysis.json')).options.score).toEqual(score);
  });

  test('Zoomed in, a part begins and ends only at a frame that is in sight', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const go = async (n: number) => { await page.locator('.scrubber input').fill(String(n)); await expect.poll(() => frame(page)).toBe(n); };
    const from = page.getByRole('button', { name: 'From here', exact: true }), to = page.getByRole('button', { name: 'Up to here', exact: true });
    await go(20); await from.click();
    await go(40); await to.click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    for (const outside of [5, 50]) { await go(outside); await expect(from).toBeDisabled(); await expect(to).toBeDisabled(); }
    await go(30);
    await from.click();
    await expect(page.locator('.motion .selection thead')).toContainText(/0\.333 s/i);
  });

  test('A video of which nothing that counts was measured has no score', async ({ page }) => {
    await start(page);
    const one = made('one', 'front run'), { evaluation } = one.analysis.report;
    const none = { ...evaluation, overall_score: null, grade: '', categories: evaluation.categories.map(c => ({ ...c, weight: 0 })), strengths: [] };
    await keep(page, { analysis: { ...one.analysis, report: { ...one.analysis.report, evaluation: none } }, summary: { ...one.summary, score: null, grade: '' } }, true);
    await page.goto('/motion');
    await expect(page.locator('.motion .entry .figure')).toHaveText('–no score');
    await openOne(page);
    await expect(page.locator('.motion .score')).toContainText('No score: nothing that counts');
    await expect(page.locator('.motion .score')).not.toContainText('100');
  });

  test('The first height given is kept for the next analyses, a later one is of its analysis', async ({ page }) => {
    await start(page);
    // The networks do not come: only what the analysis starts with matters
    await page.route('**/models/**', () => new Promise(() => undefined));
    for (const [given, then] of [['178', 178], ['165', 178]] as const) {
      await page.goto('/motion?view=new');
      await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
      await page.getByLabel('Height').fill(given);
      await page.getByRole('button', { name: 'Analyse', exact: true }).click();
      await expect(page.locator('.motion .task-steps')).toBeVisible();
      await expect.poll(async () => (JSON.parse((await readText(page, '.isostride/user/motion.json')) || '{}') as { heightCm?: number }).heightCm).toBe(then);
    }
  });

  test('A file that is no video is explained, and the next one can be analysed', async ({ page }) => {
    await start(page);
    await page.goto('/motion?view=new');
    await page.locator('.motion input[type=file]').setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('this is not a video') });
    await page.getByRole('button', { name: 'Analyse', exact: true }).click();
    await expect(page.locator('.motion .failed')).toContainText('This file is not a video that can be read', { timeout: 30_000 });
    await nav(page, 'Motion');
    await page.getByRole('heading', { name: 'Choose a video of a run' }).waitFor();
    await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
    await expect(page.locator('.motion .video-preview')).toBeVisible();
    await expect(page.locator('.motion .failed')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Analyse', exact: true })).toBeEnabled();
  });

  test('An analysis whose data are lost says so and can be deleted', async ({ page }) => {
    await start(page);
    await keep(page, { summary: made('lost', 'lost run').summary });
    await page.goto('/motion?id=lost');
    await expect(page.getByRole('heading', { name: 'This analysis is damaged' })).toBeVisible();
    await page.locator('.motion').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.waitForURL(/\/motion$/);
    await expect(page.locator('.motion .entry')).toHaveCount(0);
    await page.goto('/motion?id=none');
    await expect(page.getByRole('heading', { name: 'This analysis is not in your folder' })).toBeVisible();
  });

  test('A skeleton that goes over to somebody else is told, with the time', async ({ page }) => {
    await start(page);
    await keep(page, made('two', 'two runners', { goesOver: true }), true);
    await openOne(page, 'two');
    await expect(page.locator('.motion')).toContainText('From 0:01.1 on the skeleton is on another person or in another shot');
  });

  test('Renamed, it keeps the name in the folder', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.locator('.motion').getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Track, lap 3');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Track, lap 3');
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/motion/one/summary.json')).name).toBe('Track, lap 3');
  });

  test('A dialog stays when the text of a field is marked beyond its edge, and closes at a click outside', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.getByRole('button', { name: 'Runner and camera' }).click();
    const height = page.getByRole('dialog').getByLabel('Height');
    await height.fill('182');
    const at = (await height.boundingBox())!, y = at.y + at.height / 2;
    await page.mouse.move(at.x + 20, y); await page.mouse.down(); await page.mouse.move(5, y); await page.mouse.up();
    await expect(height).toHaveValue('182');
    await page.mouse.click(5, y);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('Frames, landings and a part of the run from the keyboard', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const first = await frame(page);
    await page.keyboard.press('Shift+ArrowRight');
    const landing = await frame(page);
    expect(landing).toBeGreaterThan(first + 5);
    await page.keyboard.press('ArrowRight');
    expect(await frame(page)).toBe(landing + 1);
    await page.getByRole('button', { name: 'From here' }).press('Enter');
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'Up to here' }).press('Enter');
    await expect(page.locator('.motion .selection thead')).toContainText(/0\.267 s/i);
    await page.getByRole('button', { name: 'Clear the selection' }).press('Enter');
    await expect(page.locator('.motion .selection')).toHaveCount(0);
  });

  test('After a pause the number is of the frame that is seen', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.evaluate(() => {
      const v = document.querySelector('.scene video') as HTMLVideoElement;
      const seen = (_: number, m: VideoFrameCallbackMetadata) => { (window as never as { seen: number }).seen = Math.round(m.mediaTime * 30); v.requestVideoFrameCallback(seen); };
      v.requestVideoFrameCallback(seen);
    });
    const wrong: string[] = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(' ');
      await page.waitForTimeout(60 + (i * 37) % 90);
      await page.keyboard.press(' ');
      await page.waitForTimeout(150);
      const [seen, paused] = await page.evaluate(() => [(window as never as { seen: number }).seen, (document.querySelector('.scene video') as HTMLVideoElement).paused] as const), told = await frame(page);
      if (paused && seen !== told) wrong.push(`frame ${seen} seen, ${told} told`);
    }
    expect(wrong).toEqual([]);
  });

  test('Measured again without the height, the ruler, which needs it, goes off', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.getByRole('button', { name: 'Ruler', exact: true }).click();
    await expect(page.locator('.motion .stage.measuring')).toBeVisible();
    await page.getByRole('button', { name: 'Runner and camera' }).click();
    await page.getByRole('dialog').getByLabel('Height').fill('');
    await page.getByRole('dialog').getByRole('button', { name: 'Measure again' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 40_000 });
    await expect(page.locator('.motion .stage.measuring')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ruler', exact: true })).toBeDisabled();
    expect(JSON.parse(await readText(page, '.isostride/motion/one/summary.json')).heightCm).toBeNull();
    // The policy of the app let the worker read the video of the folder: the picture for the list was made anew.
    await nav(page, 'Motion');
    await expect.poll(() => page.locator('.motion .entry img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  });

  test('An analysis made with the 3D model of version 0.3 opens without it, and can be measured again', async ({ page }) => {
    await start(page);
    const { analysis, summary } = made('one', 'morning run'), { report } = analysis, file = '.isostride/motion/one/analysis.json';
    const rows = report.charts.rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? [...v, 0.1, 0.2, 4] : v])));
    await keep(page, { summary, analysis: { ...analysis, options: { ...analysis.options, segments: { shank: 43 } },
      report: { ...report, run: { ...report.run, measurement_method: 'skeleton_3d' }, charts: { ...report.charts, rows, focalPx: 2304, runDir: [1, 0] } } } }, true);
    await page.evaluate(() => localStorage.setItem('motion.layers', JSON.stringify({ skeleton: true, angles: false, projection3d: true })));
    await openOne(page);
    await page.locator('.motion .toolbar').getByText('Layers').click();
    await expect(page.locator('.motion .toolbar').getByRole('checkbox')).toHaveCount(4);
    await expect(page.locator('.motion .toolbar').getByRole('checkbox', { name: 'Joint angles' })).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Turn', exact: true })).toHaveCount(0);
    expect(await page.locator('.motion').innerText()).not.toMatch(/3D/);

    await page.getByRole('button', { name: 'Runner and camera' }).click();
    await page.getByRole('dialog').getByLabel('Height').fill('182');
    await page.getByRole('dialog').getByRole('button', { name: 'Measure again' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 40_000 });
    const text = await readText(page, file), after = JSON.parse(text) as typeof analysis;
    expect(after.report.charts.rows[5].lhp).toHaveLength(3);
    expect(text).not.toMatch(/skeleton_3d|focalPx|segments"/);
  });

  test('The run on the watch is found by the time of the video, and its figures stand beside the video', async ({ page }) => {
    await openWithFolder(page, await fitFiles(3, '2026-10-01'));
    await importAll(page);
    const index = JSON.parse(await readText(page, '.isostride/derived/runs-index.json'));
    const run = [...index.runs].sort((a, b) => a.startTime.localeCompare(b.startTime)).at(-1);
    await keep(page, made('one', 'morning run', { recordedAt: new Date(Date.parse(run.startTime) + 600_000).toISOString() }), true);
    await openOne(page);
    const tied = page.locator('.motion .tied');
    await expect(tied.getByRole('combobox')).toHaveValue(run.id);
    await expect(tied.locator('tbody tr').first()).toContainText('Cadence');
    await tied.getByRole('combobox').selectOption('');
    await expect(tied.locator('tbody')).toHaveCount(0);
    const runId = async () => JSON.parse(await readText(page, '.isostride/motion/one/summary.json')).runId;
    await expect.poll(runId).toBeNull();
    // By choice, and not for want of a run at that time: the way back is there, after a reload too
    await expect(tied).toContainText('You chose no run for this video.');
    await expect(tied).not.toContainText('was going on');
    await page.reload();
    await tied.getByRole('button', { name: 'Tie it to that run' }).click();
    await expect(tied.getByRole('combobox')).toHaveValue(run.id);
    await expect.poll(runId).toBeUndefined();
    await tied.getByRole('link', { name: 'Open the run' }).click();
    await page.waitForURL(/\/run\?id=/);
  });

  test('What a video measured is a metric of its run, of the sensor video, as long as it is tied to it', async ({ page }) => {
    await openWithFolder(page, await fitFiles(2, '2026-10-01'));
    await importAll(page);
    const [run] = JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs;
    const metrics = async () => (JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs[0].metrics as string[]).filter(k => k.startsWith('video.'));
    expect(await metrics()).toEqual([]);
    await keep(page, made('one', 'morning run', { recordedAt: new Date(Date.parse(run.startTime) + 600_000).toISOString() }), true);
    // An analysis made before there was such a sensor: the app puts it into the run as it opens
    await page.goto(`/run?id=${run.id}`);
    const picker = page.getByRole('group', { name: 'Metrics shown' });
    await picker.getByRole('button', { name: 'Ground contact time', exact: true }).click();
    await picker.getByRole('button', { name: 'Cadence (video)' }).click();
    await expect(page.locator('.run-dot[data-metric="video.cadence"]')).toHaveCount(1);
    await expect(page.locator('.stat-cell[data-metric="video.cadence"][data-stat="avg"]')).toHaveText(/^1\d\d spm$/);
    await page.goto('/settings?tab=metrics');
    await expect(page.locator('.zone-row', { hasText: 'Trunk lean (video)' }).locator('.chip', { hasText: 'video' })).toBeVisible();
    // Tied to no run, and to it again, on the page of the analysis: the run follows at once
    await openOne(page);
    const tied = page.locator('.motion .tied');
    await expect(tied).toContainText('metrics of the sensor “video”');
    await tied.getByRole('combobox').selectOption('');
    await expect.poll(metrics).toEqual([]);
    await tied.getByRole('combobox').selectOption(run.id);
    await expect.poll(metrics).toContain('video.cadence');
  });

  test('A run leads to the video of it, and a video is found by its name in the palette', async ({ page }) => {
    await openWithFolder(page, await fitFiles(2, '2026-10-01'));
    await importAll(page);
    const [run, other] = JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs;
    await keep(page, made('one', 'morning run', { recordedAt: new Date(Date.parse(run.startTime) + 600_000).toISOString() }), true);
    await keep(page, made('two', LONG, { recordedAt: new Date(Date.parse(run.startTime) + 300_000).toISOString() }));
    await page.goto(`/run?id=${other.id}`);
    await page.locator('.run-actions').waitFor();
    await expect(page.locator('.run-video')).toHaveCount(0);
    await page.goto(`/run?id=${run.id}`);
    // The name of a file as a phone gives it, on the narrowest screen
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(page.locator('.run-video', { hasText: LONG })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('.run-video', { hasText: 'morning run' }).click();
    await page.waitForURL(/\/motion\?id=one$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('morning run');
    await nav(page, 'Log');
    await page.getByRole('heading', { level: 1, name: 'Log' }).waitFor();
    await page.keyboard.press('ControlOrMeta+k');
    await page.locator('.cmdk input').fill('morning');
    await page.locator('.cmdk-item.group-videos', { hasText: 'morning run' }).click();
    await page.waitForURL(/\/motion\?id=one$/);
    // Filmed more often than its actions have room for, the rest is at a click
    for (const n of [3, 4, 5]) await keep(page, made(`rep${n}`, `rep ${n}`, { recordedAt: new Date(Date.parse(run.startTime) + n * 200_000).toISOString() }));
    await page.goto(`/run?id=${run.id}`);
    await expect(page.locator('.run-video')).toHaveCount(3);
    await page.getByRole('button', { name: '2 more videos' }).click();
    await expect(page.locator('.run-video')).toHaveCount(5);
    await expect(page.getByRole('button', { name: /more video/ })).toHaveCount(0);
  });

  test('A run without a video shows its own metrics after one whose video alone was looked at', async ({ page }) => {
    await openWithFolder(page, await fitFiles(2, '2026-10-01'));
    await importAll(page);
    const [run, other] = JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs;
    await keep(page, made('one', 'morning run', { recordedAt: new Date(Date.parse(run.startTime) + 600_000).toISOString() }));
    await page.goto(`/run?id=${run.id}`);
    const picker = page.getByRole('group', { name: 'Metrics shown' }), on = picker.locator('button[aria-pressed="true"]');
    await picker.getByRole('button', { name: 'Ground contact time', exact: true }).click();
    await picker.getByRole('button', { name: 'Cadence (video)' }).click();
    for (const name of ['Pace', 'Heart rate', 'Cadence']) await picker.getByRole('button', { name, exact: true }).click();
    await expect(on).toHaveText(['Cadence (video)']);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('strideprism.runChart'))).toBe('[null,null,null,"video.cadence"]');
    await page.goto(`/run?id=${other.id}`);
    await expect(on).toHaveText(['Pace', 'Heart rate', 'Cadence', 'Ground contact time']);
    await expect(page.locator('.stat-cell[data-metric="speed"][data-stat="avg"]')).not.toBeEmpty();
  });

  test('Comparisons left open follow a video that is untied from its run', async ({ page, context }) => {
    await openWithFolder(page, await fitFiles(2, '2026-10-01'));
    await importAll(page);
    const [run, other] = JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs;
    await keep(page, made('one', 'morning run', { recordedAt: new Date(Date.parse(run.startTime) + 600_000).toISOString() }), true);
    // Another one filmed, so that the metric is still there to compare
    await keep(page, made('two', 'evening run', { recordedAt: new Date(Date.parse(other.startTime) + 600_000).toISOString() }));
    await openOne(page);
    await expect.poll(async () => JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs[0].metrics).toContain('video.cadence');
    const compare = await context.newPage(), point = compare.locator('.stacked svg circle[fill*="series-1"]');
    // As the browser slows the clock of a tab in the background: by then the other tab has written the run, and nothing is left to do
    await compare.addInitScript(() => { const usual = window.setTimeout; window.setTimeout = ((f: TimerHandler, ms = 0, ...more: unknown[]) => usual(f, ms === 300 ? 2500 : ms, ...more)) as typeof window.setTimeout; });
    await compare.goto(`/compare?items=r:${run.id}:0,r:${other.id}:1&m=video.cadence`);
    await expect(point).toHaveCount(1);
    await page.locator('.motion .tied').getByRole('combobox').selectOption('');
    await expect(point).toHaveCount(0);
    await expect(compare.locator('.stacked svg circle[fill*="series-2"], .stacked svg rect[fill*="series-2"], .stacked svg path[fill*="series-2"]')).toHaveCount(1);
    await compare.close();
  });

  test('Without its video an analysis is moved through by the arrows, and a part of it chosen', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'));
    await page.goto('/motion?id=one');
    await page.locator('.plot path').first().waitFor();
    const cursor = () => page.locator('.motion .cursor').first().evaluate(c => c.getBoundingClientRect().x);
    const first = await cursor();
    await page.keyboard.press('ArrowRight');
    const next = await cursor();
    expect(next).toBeGreaterThan(first);
    await page.keyboard.press('Shift+ArrowRight');
    expect(await cursor()).toBeGreaterThan(next);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    expect(await cursor()).toBeLessThan(first);
  });

  test('The list goes by the day of the recording, and says where it is that of the analysis', async ({ page }) => {
    await start(page);
    for (const [id, recordedAt, analysed] of [['May', '2026-05-10T10:00:00.000Z', 20], ['unknown', undefined, 15], ['November', '2026-11-18T10:00:00.000Z', 19]] as const) {
      const one = made(id, id, { recordedAt });
      await keep(page, { ...one, summary: { ...one.summary, createdAt: Date.UTC(2026, 10, analysed, 8) } });
    }
    await page.goto('/motion');
    await expect(page.locator('.motion .entry h2')).toHaveText(['November', 'unknown', 'May']);
    await expect(page.locator('.motion .entry .eyebrow')).toContainText([/^(?!analysed)/, /^analysed .*15/, /^(?!analysed)/]);
  });

  test('A video is on its day in the calendar, with a run or without, until it is switched off', async ({ page }) => {
    await openWithFolder(page, await fitFiles(3, '2026-10-01'));
    await importAll(page);
    const runs = [...JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs].sort((a, b) => a.startTime.localeCompare(b.startTime));
    const day = (at: string, days = 0) => { const d = new Date(Date.parse(at) + days * 86_400_000); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).toISOString(); };
    await keep(page, made('one', 'morning run', { recordedAt: day(runs[0].startTime) }), true);
    await keep(page, made('two', LONG, { recordedAt: day(runs[0].startTime, -20) }));
    // The clock of this camera was never set
    await keep(page, made('three', 'old clock', { recordedAt: '2000-01-01T12:00:00.000Z' }));
    await page.goto('/');
    const chips = page.locator('.calendar .video-chip'), of = (name: string) => page.locator('.cal-day').filter({ has: page.locator('.video-chip', { hasText: name }) });
    await expect(chips).toHaveCount(2);
    await expect(of('morning run').locator('.run-tile')).not.toHaveCount(0);
    await expect(of(LONG).locator('.run-tile')).toHaveCount(0);
    expect(await page.locator('.cal-week').count()).toBeLessThan(60);
    // On a phone its mark alone, inside its day
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(chips.first().locator('span')).toBeHidden();
    expect(await chips.evaluateAll(all => all.every(c => c.getBoundingClientRect().right <= c.parentElement!.getBoundingClientRect().right + 1))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('link', { name: /^Video: morning run, \d+ of 100$/ }).click();
    await page.waitForURL(/\/motion\?id=one$/);
    // Deleted, it is gone from its day too
    await page.locator('.motion').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.waitForURL(/\/motion$/);
    await nav(page, 'Log');
    await expect(chips).toHaveCount(1);
    await nav(page, 'Settings');
    await page.getByRole('tab', { name: 'Screens', exact: true }).click();
    await page.getByRole('radiogroup', { name: 'Screens' }).getByRole('radio', { name: 'Log' }).click();
    await page.getByRole('checkbox', { name: /^Videos/ }).click();
    await expect.poll(async () => JSON.parse((await readText(page, '.isostride/user/screens.json')) || '{}').log?.videos).toBe(false);
    await nav(page, 'Log');
    await page.locator('.calendar .run-tile').first().waitFor();
    await expect(chips).toHaveCount(0);
  });

  test('The day of the recording is changed: the calendar and the run follow, and the time of the file can be taken back', async ({ page }) => {
    await openWithFolder(page, await fitFiles(2, '2026-10-01'));
    await importAll(page);
    const [run] = JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs, pad = (n: number) => String(n).padStart(2, '0');
    const during = new Date(Date.parse(run.startTime) + 600_000), day = `${during.getFullYear()}-${pad(during.getMonth() + 1)}-${pad(during.getDate())}`;
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const head = page.locator('.motion .run-head .eyebrow'), change = page.getByRole('button', { name: 'Change the day of the recording' }), dialog = page.getByRole('dialog');
    const summary = async () => JSON.parse((await readText(page, '.isostride/motion/one/summary.json')) || '{}');
    await expect(head).toContainText('Day of the recording not known');
    // A day alone: in the calendar, but beside no run
    await change.click();
    await dialog.getByLabel('Time, if you know it').fill('10:00');
    await expect(dialog.getByRole('alert')).toContainText('Give the day');
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await dialog.getByLabel('Time, if you know it').fill('');
    await dialog.getByLabel('Day').fill('2030-01-01');
    await expect(dialog.getByRole('alert')).toContainText('yet to come');
    await dialog.getByLabel('Day').fill(day);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(change).toBeFocused();
    await expect(head).toContainText('Recorded');
    await expect.poll(summary).toMatchObject({ recordedAt: null, recordedDay: day });
    const tied = page.locator('.motion .tied');
    await expect(tied.getByRole('combobox')).toHaveValue('');
    // With the time its run is found
    await change.click();
    await expect(dialog.getByLabel('Day')).toHaveValue(day);
    await dialog.getByLabel('Time, if you know it').fill([during.getHours(), during.getMinutes(), during.getSeconds()].map(pad).join(':'));
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(tied.getByRole('combobox')).toHaveValue(run.id);
    await expect.poll(async () => Math.abs(Date.parse((await summary()).recordedAt) - during.getTime())).toBeLessThan(1000);
    await nav(page, 'Log');
    await expect(page.locator('.cal-day').filter({ has: page.locator('.video-chip', { hasText: 'morning run' }) }).locator('.run-tile')).not.toHaveCount(0);
    // A file whose camera wrote the time: 20 November 2026, 07:10 UTC
    await page.evaluate(async () => {
      const box = (name: string, body: number[]) => { const n = body.length + 8; return [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255, ...[...name].map(c => c.charCodeAt(0)), ...body]; };
      const u32 = (n: number) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], at = Date.UTC(2026, 10, 20, 7, 10) / 1000 + 2_082_844_800;
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('data');
      for (const p of ['.isostride', 'motion', 'one']) dir = await dir.getDirectoryHandle(p);
      const w = await (await dir.getFileHandle('video.webm')).createWritable();
      await w.write(Uint8Array.from(box('moov', box('mvhd', [...u32(0), ...u32(at), ...u32(at), ...u32(600), ...u32(1200), ...u32(0)]))));
      await w.close();
    });
    await page.goto('/motion?id=one');
    await change.click();
    await dialog.getByRole('button', { name: 'Take the time from the file' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect.poll(async () => (await summary()).recordedAt).toBe('2026-11-20T07:10:00.000Z');
    // An empty day: not known again
    await change.click();
    await dialog.getByLabel('Day').fill('');
    await dialog.getByLabel('Time, if you know it').fill('');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(head).toContainText('Day of the recording not known');
  });

  test('The run of a video fits the narrow screen of a phone', async ({ page }) => {
    await openWithFolder(page, await fitFiles(2, '2026-10-01'));
    await importAll(page);
    const [run] = JSON.parse(await readText(page, '.isostride/derived/runs-index.json')).runs;
    await keep(page, made('one', 'morning run', { recordedAt: new Date(Date.parse(run.startTime) + 600_000).toISOString() }), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await openOne(page);
    await expect(page.locator('.motion .tied').getByRole('combobox')).toHaveValue(run.id);
    await page.locator('.motion .tied tbody tr').first().waitFor();
    // Where the table is wider than its card, it scrolls inside it
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.locator('.motion .tied').evaluate(t => [...t.querySelectorAll('*:not(.table-wrap *)')].filter(e => e.getBoundingClientRect().right > t.getBoundingClientRect().right + 1).map(e => e.outerHTML.slice(0, 200)))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });

  test('A finger that scrolls the page over the charts marks nothing', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const plot = page.locator('.motion .plot');
    await plot.scrollIntoViewIfNeeded();
    const box = (await plot.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + 24, { steps: 4 });
    await expect(page.locator('.motion .plot .selected')).toHaveCount(1);
    await plot.dispatchEvent('pointercancel', { pointerId: 1 });
    await expect(page.locator('.motion .plot .selected')).toHaveCount(0);
    await page.mouse.up();
    await expect(page.locator('.motion .plot .selected')).toHaveCount(0);
  });

  test('Without its video an analysis is shown, on a narrow screen too, and takes the video back', async ({ page }) => {
    await start(page);
    await keep(page, made('bare', 'without its video', { fileName: LONG }));
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/motion?id=bare');
    await expect(page.locator('.motion .missing')).toContainText('stadium_lap_two');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.locator('.motion .missing input[type=file]').setInputFiles(VIDEO);
    await expect(page.locator('.motion .scene video')).toBeVisible();
    expect(JSON.parse(await readText(page, '.isostride/motion/bare/summary.json'))).toMatchObject({ hasVideo: true, video: 'video.webm' });
  });

  test('Deleting an analysis stops the making of its video and leaves nothing in the folder', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.locator('.motion').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.waitForURL(/\/motion$/);
    await expect(page.getByRole('heading', { name: 'Choose a video of a run' })).toBeVisible();
    await expect(readText(page, '.isostride/motion/one/summary.json')).rejects.toThrow();
  });

  test('An analysis is stopped, and that is no failure', async ({ page }) => {
    await start(page);
    // The networks do not come, so that there is time to stop it
    await page.route('**/models/**', () => new Promise(() => undefined));
    await page.goto('/motion?view=new');
    await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
    const worker = page.waitForEvent('worker');
    await page.getByRole('button', { name: 'Analyse', exact: true }).click();
    // The worker's address changes with the policy of the host, which a browser keeps with the worker's script
    expect(new URL((await worker).url()).search).toMatch(/^\?policy=[0-9a-f]{12}$/);
    await expect(page.locator('.motion .task-steps')).toBeVisible();
    // Told on the list too, with the way back to it, whether the list has anything or not
    for (const kept of [false, true]) {
      if (kept) await keep(page, made('one', 'morning run'));
      await nav(page, 'Log');
      await nav(page, 'Motion');
      await expect(page.locator('.motion .entry')).toHaveCount(kept ? 1 : 0);
      await expect(page.locator('.motion .running')).toContainText('Analysing motion.webm');
      await page.getByRole('link', { name: 'See how far it is' }).click();
    }
    await page.locator('.motion .task-steps').getByRole('button', { name: 'Stop' }).click();
    await expect(page.locator('.motion form')).toBeVisible();
    await expect(page.locator('.motion .failed')).toHaveCount(0);
  });

  test('A kept analysis opens again with its video, charts, metrics, score and height', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run', { depth: true }), true);
    await page.goto('/motion');
    await page.locator('.motion .entry').click();
    await expect.poll(() => page.evaluate(() => (document.querySelector('.scene video') as HTMLVideoElement | null)?.readyState ?? 0)).toBeGreaterThanOrEqual(2);
    await page.locator('.plot path').first().waitFor();
    await expect(page.locator('.motion .tiles .card').first()).toHaveText(/^17\d/);
    await expect(page.locator('.motion .score')).toContainText('/ 100');
    // The shares of the body measured in the video are among the metrics; the depth map asked for is not here, which is said
    await expect(page.locator('.motion .metric-groups')).toContainText(/Thigh\s*\d+\.\d cm/);
    await expect(page.locator('.motion')).toContainText('The depth map could not be made');
    await page.getByRole('button', { name: 'Runner and camera' }).click();
    await expect(page.getByRole('dialog').getByLabel('Height')).toHaveValue('178');
  });

  test('Every tool of the video and the charts can be clicked, in a window 1280 px wide', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const tools = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.motion .toolbar .tool, .motion .chip')].filter(b => b.checkVisibility()).map(b => {
      b.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { left, top, width, height } = b.getBoundingClientRect(), there = document.elementFromPoint(left + width / 2, top + height / 2);
      return [b.innerText || b.title, b === there || b.contains(there)] as const;
    }));
    expect(tools.length).toBeGreaterThanOrEqual(6);
    expect(tools.filter(([, reached]) => !reached)).toEqual([]);
  });

  test('A part up to the end of the video is played over and over', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.locator('.motion .scrubber input').fill(String(FRAMES - 18));
    await page.getByRole('button', { name: 'From here' }).click();
    await page.evaluate(() => {
      const w = window as never as { back: number }, v = document.querySelector('.scene video') as HTMLVideoElement;
      let last = w.back = 0;
      const look = () => { if (v.currentTime < last - 0.2) w.back++; last = v.currentTime; requestAnimationFrame(look); };
      look();
      (document.activeElement as HTMLElement).blur();
    });
    await page.keyboard.press(' ');
    await expect.poll(() => page.evaluate(() => (window as never as { back: number }).back), { timeout: 8000 }).toBeGreaterThanOrEqual(2);
    expect(await page.evaluate(() => (document.querySelector('.scene video') as HTMLVideoElement).paused)).toBe(false);
  });

  test('Played to its end, the last frame is shown, and playing starts anew from the first', async ({ page }) => {
    await start(page);
    // Rows between the pictures of the video, as of a video faster than the screen: the last one is never shown while it plays
    await keep(page, made('one', 'morning run', { fps: 120, frames: 150 }), true);
    await openOne(page);
    const paused = () => page.evaluate(() => (document.querySelector('.scene video') as HTMLVideoElement).paused);
    await page.keyboard.press(' ');
    await expect.poll(paused, { intervals: [50] }).toBe(false);
    await expect.poll(paused, { timeout: 8000 }).toBe(true);
    await expect.poll(() => frame(page)).toBe(149);
    await page.keyboard.press(' ');
    await expect.poll(() => frame(page), { intervals: [30] }).toBeLessThan(100);
  });

  test('Measured again, the picture of the whole run is seen as it is now, or no more', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const again = async (whole: boolean) => {
      await page.getByRole('button', { name: 'Runner and camera' }).click();
      await page.getByRole('dialog').getByRole('checkbox', { name: /^Whole run in one picture/ }).setChecked(whole);
      await page.getByRole('dialog').getByRole('button', { name: 'Measure again' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 40_000 });
    };
    await again(true);
    await again(true);
    await page.getByRole('button', { name: 'Whole run', exact: true }).click();
    await expect.poll(() => page.locator('.motion img.stage').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await again(false);
    await expect(page.locator('.motion .scene video')).toBeVisible();
    const before = await frame(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(() => frame(page)).not.toBe(before);
  });

  test('The start of the part can be taken back from the very end', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'));
    await page.goto('/motion?view=new');
    await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
    const from = page.getByRole('slider', { name: 'Start' });
    await from.fill('2.1');
    const box = (await from.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.905, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    expect(Number(await from.inputValue())).toBeLessThan(1);
    // Another screen meanwhile: the video and its part are still chosen
    const part = await page.locator('.motion .range legend').textContent() as string;
    await nav(page, 'Log');
    await nav(page, 'Motion');
    await page.locator('.motion').getByRole('link', { name: 'New analysis' }).click();
    await expect(page.locator('.motion .range legend')).toHaveText(part);
  });

  test('What the folder does not take is told, and measured results are written once it does', async ({ page }) => {
    await start(page);
    await keep(page, made('two', 'another run'));
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    const full = (on: boolean) => page.evaluate(on => {
      const proto = FileSystemFileHandle.prototype as never as { createWritable: unknown; usual?: unknown };
      proto.usual ??= proto.createWritable;
      proto.createWritable = on ? () => Promise.reject(new DOMException('No room', 'QuotaExceededError')) : proto.usual;
    }, on);
    await full(true);
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.locator('.motion input.name').fill('Tempo');
    await page.keyboard.press('Enter');
    await expect(page.getByText('The change could not be saved')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('morning run');
    await page.getByRole('button', { name: 'Runner and camera' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Height').fill('185');
    await dialog.getByRole('button', { name: 'Measure again' }).click();
    await expect(dialog.getByRole('alert')).toContainText('The analysis could not be saved', { timeout: 40_000 });
    // Said on the page too once the dialog is closed
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.motion .actions').getByRole('alert')).toContainText('results from before');
    // The focus is back where it was, not at the top of the page
    await expect(page.getByRole('button', { name: 'Runner and camera' })).toBeFocused();
    // Another analysis looked at meanwhile gives nothing up
    await page.locator('.motion .run-head').getByRole('link', { name: /Motion/ }).click();
    await page.locator('.motion .entry', { hasText: 'another run' }).click();
    await page.getByRole('button', { name: 'Runner and camera' }).click();
    await expect(dialog).toContainText('morning run');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.goBack();
    await page.locator('.motion .entry', { hasText: 'morning run' }).click();
    expect(JSON.parse(await readText(page, '.isostride/motion/one/summary.json')).heightCm).toBe(178);
    await full(false);
    await page.getByRole('button', { name: 'See why' }).click();
    await dialog.getByRole('button', { name: 'Save again' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.motion .facts')).toContainText('185 cm');
  });

  test('An analysis ended after another folder was opened stays in its own, which is told', async ({ page }) => {
    // The worker answers when told to, with what it would find
    const { report: found, poses, video } = made('x', 'x').analysis;
    await page.addInitScript(result => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, message: { type?: string }, ...more: []) {
        if (message?.type !== 'analyse') return post.call(this, message, ...more);
        (window as never as { finish: () => void }).finish = () => this.dispatchEvent(new MessageEvent('message', { data: { type: 'analysed', result: { ...result as object, thumbnail: new Blob(['x']) } } }));
      };
    }, { report: found, poses, video, backend: 'wasm', depth: null, strobe: null } as never);
    await start(page);
    await page.goto('/motion?view=new');
    await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
    await page.getByRole('button', { name: 'Analyse', exact: true }).click();
    await expect(page.locator('.motion .task-steps')).toBeVisible();
    await page.evaluate(async () => {
      const other = await (await navigator.storage.getDirectory()).getDirectoryHandle('other', { create: true });
      const user = await (await other.getDirectoryHandle('.isostride', { create: true })).getDirectoryHandle('user', { create: true });
      const w = await (await user.getFileHandle('setup.json', { create: true })).createWritable();
      await w.write('{"state":"skipped","at":"2026-11-23T00:00:00.000Z"}');
      await w.close();
      (window as never as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => other;
    });
    await nav(page, 'Settings');
    await page.getByRole('button', { name: 'Change folder…' }).click();
    await expect(page.locator('.folder-name b')).toHaveText('other');
    await page.evaluate(() => (window as never as { finish: () => void }).finish());
    await expect(page.getByText('The analysis is in the folder data, where it was begun.')).toBeVisible();
    await nav(page, 'Motion');
    await expect(page.getByRole('heading', { name: 'Choose a video of a run' })).toBeVisible();
  });

  test('An analysis cut off while it was written is shown as damaged and can be deleted', async ({ page }) => {
    await start(page);
    await putText(page, '.isostride/motion/20261201-081500-abcd/analysis.json', '{"id":');
    await page.goto('/motion');
    await expect(page.locator('.motion .entry')).toContainText('damaged');
    await page.locator('.motion .entry').click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('heading', { name: 'Choose a video of a run' })).toBeVisible();
  });

  test('On the narrowest screen the exports are all in sight', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await page.setViewportSize({ width: 320, height: 640 });
    await openOne(page);
    await page.locator('.motion .actions summary').click();
    const { x, width } = (await page.locator('.motion .actions .menu-list').boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(320);
  });

  test('In a narrow window the arrows scroll the table that has the focus', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await openOne(page);
    await page.setViewportSize({ width: 360, height: 740 });
    const at = await frame(page), table = page.locator('.motion .detail').last().locator('..');
    await table.evaluate(t => { t.tabIndex = 0; t.scrollIntoView({ block: 'center' }); t.focus(); });
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(() => table.evaluate(t => t.scrollLeft)).toBeGreaterThan(50);
    expect(await frame(page)).toBe(at);
  });

  test('A folder that cannot be read is no folder without analyses', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await page.addInitScript(() => {
      const proto = FileSystemDirectoryHandle.prototype, open = proto.getDirectoryHandle;
      proto.getDirectoryHandle = function (name, options) {
        return name === 'motion' ? Promise.reject(new DOMException('The disk is gone', 'NotReadableError')) : open.call(this, name, options);
      };
    });
    for (const url of ['/motion', '/motion?id=one']) {
      await page.goto(url);
      await expect(page.locator('.motion').getByRole('alert')).toContainText('Your analyses cannot be read');
      await expect(page.locator('.motion')).not.toContainText(/Choose a video|not in your folder/);
    }
  });

  test.describe('in Polish', () => {
    test.use({ locale: 'pl-PL' });
    test('An analysis is wholly in Polish, its evaluation too', async ({ page }) => {
      await fakeFolderPicker(page);
      await page.goto('/');
      await page.locator('.welcome-step .btn').first().click();
      await page.waitForURL(/\/setup$/);
      await keep(page, made('one', 'bieg poranny', { goesOver: true }), true);
      await openOne(page);
      const left = await english(page);
      await page.getByRole('button', { name: 'Biegacz i kamera' }).click();
      left.push(...await english(page));
      await page.goto('/motion?view=new');
      await page.getByText('Sieci', { exact: true }).click();
      await page.getByLabel('Wzrost').fill('17');
      left.push(...await english(page));
      await page.goto('/settings?tab=motion');
      await page.getByLabel('Pewność wykrywania').fill('5');
      await page.getByText('Pokaż zakresy i wagi').click();
      await page.getByLabel('Kadencja, od').fill('300');
      left.push(...await english(page));
      expect(left).toEqual([]);
      // The screen is named Ruch, wherever it is named
      await expect(page.getByRole('tab', { name: 'Ruch', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.sidebar a[href="/motion"]')).toContainText('Ruch');
      await expect(page.locator('body')).not.toContainText('Motion');
      await page.goto('/motion');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ruch');
      await expect(page.locator('body')).not.toContainText('Motion');
      await openOne(page);
      await expect(page.locator('.motion')).toContainText('Nad czym pracować');
      expect(await page.locator('.motion .detail, .motion .technique, .motion .score').allInnerTexts().then(all => all.join(' ').match(/\b(the|good|and|with|of|short|high|ideal|weight)\b/gi) ?? [])).toEqual([]);
    });
  });

  test.describe('Two side by side', () => {
    const DAYS = { one: '2026-10-01T08:00:00.000Z', two: '2026-11-01T08:00:00.000Z' };
    /** Of another cadence each, so that only videos kept in step land together. */
    async function two(page: Page, videos = true): Promise<void> {
      await start(page);
      await keep(page, made('one', 'spring run', { recordedAt: DAYS.one, cadence: 160 }), videos);
      await keep(page, made('two', 'autumn run', { recordedAt: DAYS.two, cadence: 184 }), videos);
    }
    const ready = (page: Page) => expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>('.sides video')].filter(v => v.readyState >= 2 && !v.seeking).length)).toBe(2);
    const frames = async (page: Page) => (await page.locator('.sides .time').allInnerTexts()).map(x => Number(x.match(/frame (\d+)/)![1]));
    const landings = (id: 'one' | 'two') => made(id, id, { cadence: id === 'one' ? 160 : 184 }).analysis.report.charts.events!.filter(e => !e.s.startsWith('T'));

    test('From the list the two last ones open, the earlier first, and from an analysis the other beside it', async ({ page }) => {
      await two(page);
      await page.goto('/motion');
      await page.getByRole('link', { name: 'Compare two' }).click();
      const a = page.getByLabel('Video A', { exact: true }), b = page.getByLabel('Video B', { exact: true });
      await expect(a).toHaveValue('one');
      await expect(b).toHaveValue('two');
      await page.getByRole('button', { name: 'Swap' }).click();
      await expect(a).toHaveValue('two');
      await expect(b).toHaveValue('one');
      await page.getByRole('button', { name: 'Mirror B' }).click();
      await expect(page.locator('.sides video').nth(1)).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
      await expect(page.locator('.sides video').nth(0)).toHaveCSS('transform', 'none');
      await page.goBack();
      await expect(page.locator('.motion .entry')).toHaveCount(2);
      await openOne(page);
      await page.getByRole('link', { name: 'Compare', exact: true }).click();
      await expect(a).toHaveValue('one');
      await expect(b).toHaveValue('two');
    });

    test('At each landing of one the other lands on the same foot, also after they were played', async ({ page }) => {
      await two(page);
      await page.goto('/motion?view=compare');
      await ready(page);
      const one = landings('one'), other = landings('two'), from = other.findIndex(e => e.s === one[0].s);
      expect(await frames(page)).toEqual([one[0].f, other[from].f]);
      await page.getByRole('button', { name: 'Next landing' }).click();
      await expect.poll(() => frames(page)).toEqual([one[1].f, other[from + 1].f]);
      await page.keyboard.press('Shift+ArrowRight');
      await expect.poll(() => frames(page)).toEqual([one[2].f, other[from + 2].f]);
      await page.keyboard.press('Shift+ArrowLeft');
      await expect.poll(() => frames(page)).toEqual([one[1].f, other[from + 1].f]);
      // Played, both move, and each picture is where the skeleton says
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>('.sides video')].every(v => !v.paused))).toBe(true);
      await page.waitForTimeout(700);
      await page.getByRole('button', { name: 'Pause' }).click();
      await ready(page);
      const [a, b] = await frames(page), times = await page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>('.sides video')].map(v => v.currentTime));
      expect(Math.abs(times[0] - a / 30)).toBeLessThan(0.02);
      expect(Math.abs(times[1] - b / 30)).toBeLessThan(0.02);
      // Of the step they are in, both have made the same share
      const i = Math.min(Math.max(one.findLastIndex(e => e.f <= a), 0), one.length - 2, other.length - from - 2);
      const share = (list: typeof one, k: number, f: number) => (f - list[k].f) / (list[k + 1].f - list[k].f);
      expect(Math.abs(share(one, i, a) - share(other, from + i, b))).toBeLessThan(0.2);
    });

    test('The metrics stand beside each other, with the difference of what is shown', async ({ page }) => {
      await two(page);
      await page.goto('/motion?view=compare&a=one&b=two');
      const row = page.locator('.versus tr', { has: page.getByRole('rowheader', { name: 'Cadence', exact: true }) }).last();
      await row.waitFor();
      const cells = await row.locator('td').allInnerTexts();
      const [a, b, less] = cells.map(c => parseInt(c.replace('+', ''), 10));
      expect(b).toBeGreaterThan(a);
      expect(less).toBe(b - a);
      expect(cells[2]).toMatch(/^\+/);
    });

    test('Two that do not compare are said not to, and why', async ({ page }) => {
      await two(page, false);
      const run = (id: string, change: object) => { const other = made(id, id); Object.assign(other.analysis.report.run, change); return keep(page, other); };
      await run('front', { camera_view: 'front' });
      await run('slow', { cadence_spm: null, avg_ground_contact_ms: null, slow_motion: [[0, 2.067]] });
      await run('wrong', { cadence_spm: 20 });
      const told = page.locator('.motion .notes');
      for (const [id, text] of [['front', 'filmed from different sides'], ['slow', 'One of the two is in slow motion'], ['wrong', 'The results of B cannot be right']] as const) {
        await page.goto(`/motion?view=compare&a=one&b=${id}`);
        await expect(told).toContainText(text);
      }
      const still = made('still', 'still');
      still.analysis.report.charts.events = [];
      await keep(page, still);
      const apart = page.getByText('the videos only start together');
      await page.goto('/motion?view=compare&a=one&b=still');
      await expect(apart).toBeVisible();
      await page.goto('/motion?view=compare&a=one&b=two');
      await expect(page.locator('.versus')).toBeVisible();
      await expect(apart).toHaveCount(0);
      await expect(told).not.toContainText(/different sides|slow motion|cannot be right/);
    });

    test('Mirrored, the second is turned with its skeleton, also changed over with the first, until another is chosen', async ({ page }) => {
      await two(page, false);
      await keep(page, made('three', 'winter run'));
      await page.goto('/motion?view=compare&a=one&b=two');
      // The skeleton alone, without its words: which columns of the canvas have something drawn in them
      await page.getByText('Layers', { exact: true }).click();
      await page.getByLabel('Joint angles').uncheck();
      await page.keyboard.press('Escape');
      const columns = (side: number) => page.locator('.sides canvas').nth(side).evaluate((c: HTMLCanvasElement) => {
        const { data, width, height } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
        return Array.from({ length: width }, (_, x) => { for (let y = 0; y < height; y++) if (data[(y * width + x) * 4 + 3] > 128) return 1; return 0 as number; });
      });
      /** Drawn columns that differ, as a share of the drawn ones. */
      const apart = (x: number[], y: number[]) => x.filter((v, i) => v !== y[i]).length / x.filter(Boolean).length;
      const first = await columns(0), before = await columns(1), mirror = page.getByRole('button', { name: 'Mirror B' });
      expect(apart(before, [...before].reverse())).toBeGreaterThan(0.05);
      await mirror.click();
      await expect(mirror).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => apart([...before].reverse(), await columns(1))).toBeLessThan(0.03);
      expect(await columns(0)).toEqual(first);
      await page.getByRole('button', { name: 'Swap' }).click();
      await expect(page.getByLabel('Video B', { exact: true })).toHaveValue('one');
      await expect(mirror).toHaveAttribute('aria-pressed', 'true');
      await page.getByLabel('Video B', { exact: true }).selectOption('three');
      await expect(mirror).toHaveAttribute('aria-pressed', 'false');
    });

    test('Without the videos the skeletons are moved through, and played', async ({ page }) => {
      await two(page, false);
      await page.goto('/motion?view=compare&a=one&b=two');
      await expect(page.getByText('The video is not in your folder, so only the skeleton is shown.')).toHaveCount(2);
      const before = await frames(page);
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await frames(page))[0]).toBe(before[0] + 1);
      await page.keyboard.press(' ');
      await expect.poll(async () => (await frames(page))[1]).toBeGreaterThan(before[1] + 5);
    });

    test('A single analysis has nothing beside it, and one that is gone is told', async ({ page }) => {
      await start(page);
      await keep(page, made('one', 'spring run'), true);
      await page.goto('/motion');
      await expect(page.locator('.motion .entry')).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Compare two' })).toHaveCount(0);
      await page.goto('/motion?view=compare');
      await expect(page.getByRole('heading', { name: 'Two analyses are needed' })).toBeVisible();
      await page.goto('/motion?view=compare&a=gone&b=one');
      await expect(page.locator('.motion').getByRole('alert')).toContainText('A: This analysis is not in your folder');
    });

    test('Both fit a phone, one under the other', async ({ page }) => {
      await two(page);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/motion?view=compare&a=one&b=two');
        await ready(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      const [a, b] = await page.locator('.sides .stage').evaluateAll(all => all.map(e => e.getBoundingClientRect()).map(r => ({ top: r.top, bottom: r.bottom })));
      expect(b.top).toBeGreaterThan(a.bottom);
      expect(b.bottom - a.top).toBeLessThan(844);
    });
  });

  test('The screen passes the accessibility checks, light and dark', async ({ page }) => {
    await start(page);
    await keep(page, made('one', 'morning run'), true);
    await keep(page, made('two', 'evening run'), true);
    const found: string[] = [];
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const url of ['/motion', '/motion?view=new', '/motion?view=compare', '/motion?id=one']) {
        if (url.endsWith('one')) await openOne(page); else { await page.goto(url); await page.locator('.motion h1').waitFor(); }
        await page.waitForTimeout(300);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        found.push(...violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${url} (${scheme}): ${v.id} ${v.nodes.length}× ${v.nodes[0].target.join(' ')} ${v.nodes[0].failureSummary?.slice(0, 200)}`));
      }
    }
    expect(found).toEqual([]);
  });
});
