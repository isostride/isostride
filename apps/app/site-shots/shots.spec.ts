import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { filmed } from './runner';
import { TEST_DATA, addFromPicker, clearAnalysis, nav, readText, showList } from '../e2e/support';

/**
 * The site's screenshots (apps/site/public/shots): the whole window of the app on its demo (core/demo, the
 * sample runner the app makes when it is opened with ?demo), never on anybody's own runs. Not part of the
 * test suite:
 *   npx playwright test -c playwright.shots.config.ts
 * then, in apps/site/public/shots: for f in *.png; do cwebp -q 82 -m 6 $f -o ${f%.png}.webp; done; rm *.png
 * With SHOTS_LANG=pl the same screens in Polish, into apps/site/public/shots/pl ("pamietaj o screensjota
 * polskich w wersji polskiej strony"): the demo is made in Polish (its titles and tags), the app is driven
 * in English and put in Polish for each shot.
 */
const LANG = process.env.SHOTS_LANG === 'pl' ? 'pl' : 'en';
const OUT = path.resolve(TEST_DATA, '../../../site/public/shots', LANG === 'en' ? '' : LANG);
/** The demo's segment of 1 km repetitions, as the demo names it in its language (core/demo/words.ts). */
const KM_REPS = LANG === 'pl' ? /^Powtórzenia 1 km/ : /^1 km reps/;
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light', locale: 'en-GB' });

/** Puts the app in a language (as Settings › Display does) and reloads the screen shown. */
async function language(page: Page, lang: string) {
  await page.evaluate((l) => localStorage.setItem('isostride.language', l), lang);
  await page.reload();
  await page.locator('html:not([data-lang-pending])').waitFor();
  await page.waitForTimeout(5000);
}

/**
 * The whole window, as the runner sees it; in Polish, the screen put in Polish for it, then back. `after`
 * settles the screen once it is in the language of the shot (a reload): what to scroll to, what to wait for.
 */
async function shot(page: Page, name: string, after?: () => Promise<void>) {
  if (LANG !== 'en') await language(page, LANG);
  await page.evaluate(() => window.scrollTo(0, 0));
  await after?.();
  await page.mouse.move(700, 895);
  await page.waitForTimeout(1500);
  await fs.mkdir(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('shot', name, (await page.locator('h1').first().textContent().catch(() => '')) ?? '');
  if (LANG !== 'en') await language(page, 'en');
}

/** The demo made in the language of the shots, the two years whole; then the app driven in English. */
async function demo(page: Page) {
  await page.goto('/');
  await page.evaluate((l) => localStorage.setItem('isostride.language', l), LANG);
  await page.goto('/dashboard?demo');
  const bar = page.locator('.demo-bar');
  await bar.waitFor({ timeout: 180_000 });
  // Until the earlier history is in too: the two years whole.
  await expect(bar.getByRole('status')).toHaveCount(0, { timeout: 600_000 });
  if (LANG !== 'en') await language(page, 'en');
  await page.waitForTimeout(4000);
}

/**
 * Statistics: a pivot by year and month, the training and the fitness markers of Capacity side by side, the
 * critical pace and the critical power charted together month by month, each on its own scale.
 */
async function analysis(page: Page) {
  await page.goto('/statistics?rows=year,month&values=distance.sum,load.sum,pace.mean,cs.last,cp.last,vdot.last&col=cs.last,cp.last&chart=line');
  const table = page.getByRole('region', { name: 'The pivot' });
  await expect(table.locator('tfoot td').nth(3)).toHaveText(/\d:\d\d/, { timeout: 120_000 });
  await page.waitForTimeout(3000);
  await shot(page, 'analysis');
}

/** Where the demo's folder is in the browser's storage (lib/client/demo). */
const DEMO = 'IsoStride demo';

/**
 * Motion: a run of the demo with a video of it, a generated picture of a runner with its skeleton and sample measures
 * (./runner), at a landing.
 */
async function motion(page: Page) {
  const { video, analysis, summary } = await filmed();
  const runs = JSON.parse(await readText(page, '.isostride/derived/runs-index.json', DEMO)).runs as { id: string; startTime: string; title?: string }[];
  const run = runs.filter((r) => /[4-9] × 1 km/.test(r.title ?? '')).at(-1)!, recordedAt = new Date(Date.parse(run.startTime) + 1_140_000).toISOString();
  await page.evaluate(async ({ DEMO, files }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(DEMO);
    for (const p of ['.isostride', 'motion', 'demo']) dir = await dir.getDirectoryHandle(p, { create: true });
    for (const [name, base64] of files) {
      const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
      await w.close();
    }
  }, { DEMO, files: [['video.webm', video.toString('base64')], ...[['analysis.json', analysis], ['summary.json', { ...summary, name: run.title, createdAt: Date.parse(recordedAt) + 3_600_000, recordedAt, runId: run.id }]].map(([n, v]) => [n as string, Buffer.from(JSON.stringify(v)).toString('base64')])] as [string, string][] });
  await page.goto('/motion?id=demo');
  const atLanding = async () => {
    await expect.poll(() => page.evaluate(() => (document.querySelector('.scene video') as HTMLVideoElement | null)?.readyState ?? 0)).toBeGreaterThanOrEqual(2);
    // The 4th landing is of the right foot, as in the picture
    await page.locator('.scene video').evaluate((v: HTMLVideoElement) => { v.currentTime = 0; });
    await page.waitForTimeout(300);
    for (let i = 0; i < 4; i++) await page.locator('.motion').getByRole('button', { name: /^(Next landing|Następne lądowanie)/ }).click();
    await page.waitForTimeout(800);
  };
  await atLanding();
  await shot(page, 'motion', atLanding);
}

test('site shots', async ({ page }) => {
  test.setTimeout(900_000);
  await demo(page);

  await page.goto('/dashboard');
  await page.locator('.perf-widget, .tile, [class*="tile"]').first().waitFor({ timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(6000);
  await shot(page, 'dashboard');

  // The Log: the calendar at the lab test's week, its measurements (VO2max, the threshold heart rates) between the runs;
  // then that day opened, with the form of a new VO2max.
  await page.locator('.sidebar').getByRole('link', { name: /Log$/ }).click();
  await page.getByRole('heading', { name: 'Log' }).waitFor();
  await page.locator('.measure-chip').first().waitFor({ timeout: 60_000 });
  const lab = await page.evaluate(() => {
    const chip = [...document.querySelectorAll('.measure-chip')].find((c) => /^VO2max 54/.test(c.textContent ?? ''));
    const day = chip?.closest('.cal-day');
    const row = day?.closest('[data-week]') as HTMLElement | null;
    if (!day || !row) return null;
    const index = [...row.querySelectorAll('.cal-day')].indexOf(day);
    const d = new Date(`${row.dataset.week}T12:00:00`);
    d.setDate(d.getDate() + index);
    const pad = (n: number) => String(n).padStart(2, '0');
    return { week: row.dataset.week!, day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
  });
  if (!lab) throw new Error('no lab test in the demo');
  const atWeek = async () => {
    await page.locator('.measure-chip').first().waitFor({ timeout: 60_000 });
    await page.evaluate((w) => document.querySelector(`[data-week="${w}"]`)?.scrollIntoView({ block: 'center' }), lab.week);
    await page.waitForTimeout(800);
  };
  await atWeek();
  await shot(page, 'log', atWeek);
  await page.goto(`/?day=${lab.day}&add=vo2max`);
  const dialogUp = async () => { await page.getByRole('dialog').waitFor({ timeout: 60_000 }); await page.getByRole('form', { name: /VO2max/ }).waitFor(); await page.waitForTimeout(800); };
  await dialogUp();
  await shot(page, 'measure', dialogUp);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  // The Workouts screen: the demo runner's library, its 1 km repetitions open in the editor (opened again after the shot's reload
  // in its language, which forgets the workout open).
  await page.goto('/workouts');
  const editorUp = async () => {
    await page.getByRole('region', { name: /^(Library|Biblioteka)$/ }).getByRole('button', { name: /^5 × 1 km/ }).click();
    await page.getByRole('img', { name: /^(The steps by their effort|Kroki według wysiłku)/ }).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(800);
  };
  await editorUp();
  await shot(page, 'workouts', editorUp);

  await page.goto('/');
  await showList(page);
  // A session of 1 km repetitions (not the short one of a race week).
  await page.locator('tr.row', { hasText: /[4-9] × 1 km/ }).first().click();
  await page.getByRole('img', { name: /^Run metrics · / }).waitFor();
  await page.waitForTimeout(2500);
  await shot(page, 'run');

  // The same session lap by lap, each lap by its end: the heart rate at the end of each rep, its trend over the reps and its fall
  // in the minute of each jog after.
  await page.getByRole('radiogroup', { name: 'Chart' }).getByRole('radio', { name: 'Laps' }).click();
  await page.locator('.run-laps').getByRole('radio', { name: 'End', exact: true }).click();
  await page.getByRole('img', { name: /^Laps · / }).waitFor();
  console.log('laps:', ((await page.locator('.laps-trend text').allTextContents()) ?? []).join(' | '));
  // The view in the link (a quarter of a second after its last change) before the shot's reload puts the screen in Polish.
  await expect.poll(() => new URL(page.url()).searchParams.get('c')).toBe('laps~end');
  await shot(page, 'laps');

  await nav(page, 'Comparisons');
  await clearAnalysis(page);
  await addFromPicker(page, KM_REPS);
  await page.locator('.item-chip').first().waitFor({ timeout: 60_000 });
  // The views take their choices from the link: Over time's metrics (m), the Distribution's metric (dx) and its series (series).
  const setView = async (set: Record<string, string | null>) => {
    const u = new URL(page.url());
    for (const [k, v] of Object.entries(set)) { if (v === null) u.searchParams.delete(k); else u.searchParams.set(k, v); }
    await page.goto(u.pathname + u.search);
  };
  await setView({ m: 'speed,groundContactTime', v: null, series: null });
  await page.getByRole('img', { name: /^Over time · Ground contact/ }).waitFor({ timeout: 120_000 });
  await shot(page, 'trend');

  // The same repetitions in two pairs of shoes: the Distribution of ground contact time, a series a pair.
  await setView({ v: 'dist', dx: 'groundContactTime', dy: null, series: 'shoes' });
  await page.locator('.dist-bar').first().waitFor({ timeout: 60_000 });
  console.log('ab:', ((await page.locator('.compare-keys').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 300));
  await shot(page, 'ab');

  for (const [tab, view] of [['load', 'form'], ['capacity', 'critical']]) {
    await page.goto(tab === 'overview' ? '/performance' : `/performance?tab=${tab}&view=${view}`);
    await page.getByRole('heading', { name: 'Fitness' }).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(5000);
    if (view === 'critical') console.log(view + ':', ((await page.locator('.perf-widget').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 300));
    await shot(page, view || 'performance');
  }

  // The curve of the 90 days, by the model in use, with the bests on it.
  await page.goto('/performance?tab=capacity&view=efforts');
  await page.getByRole('heading', { name: 'Fitness' }).waitFor({ timeout: 60_000 });
  await page.locator('.chart-note[data-model]').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  await shot(page, 'curve');

  // What if: 20 minutes 10 s/km faster than the best of that length.
  await page.goto('/performance?tab=whatif&view=curve');
  const pace = page.getByRole('textbox', { name: 'Effort 1: pace' });
  await pace.waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2000);
  const [m, sec] = (await pace.inputValue()).split(':').map(Number);
  const faster = m * 60 + sec - 10;
  await pace.fill(`${Math.floor(faster / 60)}:${String(faster % 60).padStart(2, '0')}`);
  await pace.blur();
  await page.getByRole('img', { name: 'Pace curve now and with the effort' }).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  await shot(page, 'whatif');

  await analysis(page);
  await motion(page);
});

/** The Motion shot alone: npx playwright test -c playwright.shots.config.ts -g "motion shot". */
test('motion shot', async ({ page }) => {
  test.setTimeout(900_000);
  await demo(page);
  await motion(page);
});

/** The Statistics shot alone: npx playwright test -c playwright.shots.config.ts -g "analysis shot". */
test('analysis shot', async ({ page }) => {
  test.setTimeout(900_000);
  await demo(page);
  await analysis(page);
});
