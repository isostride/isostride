import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../site/app/content';
import { APP_URL, DEMO_URL } from '../../../site/app/links';

const SITE = path.resolve(__dirname, '../../../site');
const home = fs.readFileSync(path.join(SITE, 'app/Home.tsx'), 'utf8');
const en = CONTENT.en;
/** Every text of a page's content, joined (the nodes with links and code read as their strings). */
const all = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(all).join(' ') : v && typeof v === 'object' ? Object.values(v as Record<string, unknown>).map(all).join(' ') : '');
const text = all(en);

describe('Site in plain statements', () => {
  it('Site says what it is', () => {
    // The heading says what it is; the sections, in their order.
    expect(en.hero.h1).toBe('IsoStride is an open platform for analysing your running training.');
    expect(home).toContain('<span className="wordmark">IsoStride</span>');
    expect([en.why.h2, en.local.h2, en.metrics.h2, en.motion.h2, en.models.h2, en.log.h2, en.open.h2, en.start.h2]).toEqual(['Why it exists', 'Local and open source', 'Analysis of metrics', 'Running technique', 'Fitness models', 'Training log', 'An open platform', 'Getting started']);
    // Why: training logs with limited analysis, few open tools; analysis first, a log and a planner beside it (no feed).
    expect(text).toMatch(/Most running apps are training logs\./);
    expect(text).toMatch(/Their tools for analysing and comparing the data are limited\./);
    expect(text).toMatch(/Open tools of this kind for running are hard to find\./);
    expect(text).toMatch(/IsoStride starts from the other end\./);
    expect(text).toMatch(/The log is there too, because the analysis needs it\./);
    expect(text).toMatch(/There is a planner too, for workouts and plans of weeks, kept in step with COROS; there is no feed and no sharing\./);
    expect(text).toMatch(/Workouts built step by step/);
    // The log: each value holds from the day measured, an old run computed by those of its day.
    expect(text).toMatch(/Measuring today does not rewrite last year\./);
    // Local and open: no server, no account, nothing uploaded.
    expect(text).toMatch(/There is no server and no account\./);
    expect(text).toMatch(/never uploaded/);
    // The models with the methods they are taken from.
    for (const method of ['Banister TRIMP (1991)', 'Edwards TRIMP (1993)', 'Monod and Scherrer (1965)', 'Riegel’s power law (1981)', 'Daniels and Gilbert (1979)', 'Seiler']) expect(text, method).toContain(method);
    // Open to models and analyses of one's own, and an invitation to code or ideas.
    expect(text).toMatch(/Your own model/);
    expect(text).toMatch(/Your own analysis/);
    expect(text).toMatch(/Code or ideas, both help\./);
    // Screenshots of the whole app on demo data only, said so without a word of the runner behind them.
    expect(text).toMatch(/The screens on this page show demo data;/);
    expect(en.heroShot.caption).not.toMatch(/made-up|critical speed of about/);
    expect(CONTENT.pl.heroShot.caption).not.toMatch(/fikcyjn|zmyślon/);
    expect(text).not.toMatch(/critical speed of about/);
    const shots = ['dashboard', ...en.metrics.shots.map(([name]) => name), ...en.motion.shots.map(([name]) => name), ...en.models.shots.map(([name]) => name), ...en.log.shots.map(([name]) => name)];
    expect(shots.length).toBeGreaterThanOrEqual(5);
    for (const s of shots) expect(fs.existsSync(path.join(SITE, 'public/shots', `${s}.webp`)), s).toBe(true);
    // The demo (a demo option on the site): one button under the
    // hero, to the app opened on the demo, said to be a sample runner's (not a made-up one: the point is not to hide that it is
    // not a real athlete, but to word it plainly); the caption of the first screenshot leads there too.
    expect(DEMO_URL).toBe(`${APP_URL}/?demo`);
    expect([...home.matchAll(/<a className="btn[^"]*" href=\{DEMO_URL\}/g)]).toHaveLength(1);
    for (const c of [en, CONTENT.pl]) { expect(c.demo.cta).toBeTruthy(); expect(c.demo.note).toMatch(/sample runner|przykładowego biegacza/); }
    // A single button to the app, in the top bar: not 3.
    const toApp = [...home.matchAll(/<a className="btn[^"]*" href=\{APP_URL\}/g)];
    expect(toApp).toHaveLength(1);
    expect(home.indexOf(toApp[0][0])).toBeLessThan(home.indexOf('</header>'));
  });

  it('Site shows the running technique', () => {
    // Said at the top of the page already, and in its description.
    for (const [c, video] of [[en, /technique from a video/], [CONTENT.pl, /technikę .*z nagrania/]] as const) for (const s of [c.hero.lead, c.description]) expect(s).toMatch(video);
    // In Polish the screen is Ruch, in the captions of the pictures too.
    expect(JSON.stringify(CONTENT.pl)).not.toMatch(/\bMotion\b/);
    // Motion: from a video that is not uploaded; what the app does fetch for it is said where the network is.
    for (const [c, stays, fetched] of [[en, /the video is not uploaded\./, /neural networks of Motion.*downloaded once/], [CONTENT.pl, /nagranie nie jest nigdzie wysyłane\./, /ekran Ruch.*raz pobiera sieci neuronowe/]] as const) {
      expect(c.motion.lead).toMatch(stays);
      expect(all(c.local.qa)).toMatch(fetched);
      expect(all(c.motion.shots)).toMatch(/generated by AI, not a real person.*sample data|wygenerowany przez AI, nie prawdziwa osoba.*dane przykładowe/);
    }
  });

  it('Site says the same in Polish', () => {
    // Requirement "Site in English and Polish": the same page, as many sections, rows and pictures, each text in Polish.
    const pl = CONTENT.pl;
    const shape = (c: typeof en) => [c.nav.length, c.why.paragraphs.length, c.local.qa.length, c.metrics.rows.length, c.metrics.shots.map(([n]) => n), c.motion.rows.length, c.motion.shots.map(([n]) => n), c.models.rows.length, c.models.shots.map(([n]) => n), c.log.rows.length, c.log.shots.map(([n]) => n), c.open.rows.length, c.start.steps.length];
    expect(shape(pl)).toEqual(shape(en));
    expect(pl.hero.h1).toBe('IsoStride: otwarta platforma do analizy treningu biegowego.');
    expect([pl.why.h2, pl.local.h2, pl.metrics.h2, pl.motion.h2, pl.models.h2, pl.log.h2, pl.open.h2, pl.start.h2]).toEqual(['Dlaczego IsoStride', 'Dane zostają u Ciebie', 'Analiza metryk', 'Technika biegu', 'Modele kondycji', 'Dziennik treningowy', 'Otwarty kod, otwarta platforma', 'Jak zacząć']);
    // Its screenshots are of the app in Polish, each there (apps/site/public/shots/pl).
    for (const s of ['dashboard', ...pl.metrics.shots.map(([n]) => n), ...pl.motion.shots.map(([n]) => n), ...pl.models.shots.map(([n]) => n), ...pl.log.shots.map(([n]) => n)]) expect(fs.existsSync(path.join(SITE, 'public/shots/pl', `${s}.webp`)), s).toBe(true);
    // No English sentence left in the Polish page.
    const plText = all(pl);
    for (const sentence of ['There is no server', 'training logs', 'Getting started', 'Open full size']) expect(plText).not.toContain(sentence);
  });
});
