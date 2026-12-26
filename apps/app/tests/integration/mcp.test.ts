import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PATHS, readJson, readOutside, writeJson } from '@isostride/core/fs';
import { ALGORITHM_VERSION, dayOfTime, type RunsIndex } from '@isostride/core/kernel';
import { importFolder, seedDemo } from '@isostride/core/pipeline';
import { dayAfter, mondayOfDay, readPlan, todayDay } from '@isostride/core/plan';
import { readSettings } from '@isostride/core/settings';
import { DiskFolder } from '../../../mcp/src/diskFolder';
import { INSTRUCTIONS, TOOLS, createServer } from '../../../mcp/src/server';
import { Workspace } from '../../../mcp/src/workspace';
import { recordMeasure } from '../support/fixtures';

/**
 * The MCP server as an agent meets it: a client of the protocol over the demo runner's last months, on disk. Each test leaves the folder
 * as it found it, by the server's own undo, as the tests run in any order.
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isostride-mcp-'));
const folder = new DiskFolder(path.join(dir, 'data'));
let client: Client;
const text = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
  return { said: r.content[0].text, error: !!r.isError };
};
/** What a tool answers; an error fails the test with its words. */
const call = async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
  const { said, error } = await text(name, args);
  if (error) throw new Error(`${name}: ${said}`);
  try { return JSON.parse(said); } catch { return said; }
};
const refused = async (name: string, args: Record<string, unknown> = {}) => { const r = await text(name, args); expect(r.error, `${name} was not refused: ${r.said.slice(0, 200)}`).toBe(true); return r.said; };
const entered = () => Object.fromEntries(fs.readdirSync(path.join(folder.root, PATHS.user)).sort().map((f) => [f, fs.readFileSync(path.join(folder.root, PATHS.user, f), 'utf8')]));
const index = async () => (await readJson<RunsIndex>(folder, PATHS.runsIndex))!.runs;
/** Over every change the tests make: how many were undone, and the runner's files left other than they were. */
const undone = { changes: 0, differing: 0 };
/** Does the work, checks it by `check`, takes every change back and finds the runner's files as they were. */
async function andBack(work: () => Promise<void>) {
  const before = entered();
  const latest = (await call('list_changes', { limit: 1 }))[0]?.id ?? '';
  try { await work(); } finally {
    for (const c of await call('list_changes', { limit: 100 })) if (c.id > latest && !c.undone_by && !c.undoes) { await call('undo', { change: c.id, force: true }); undone.changes++; }
  }
  const after = entered();
  undone.differing += [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]).length;
  expect(entered()).toEqual(before);
}

// The demo is made here, longer than a hook has by itself when every test runs at once.
beforeAll(async () => {
  fs.mkdirSync(folder.root, { recursive: true });
  await seedDemo(folder, { part: 'recent', lang: 'en' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1' });
  await Promise.all([createServer(folder).connect(b), client.connect(a)]);
}, 120_000);
afterAll(async () => {
  await recordMeasure('undoneChanges', undone.changes);
  await recordMeasure('undoFilesDiffering', undone.differing);
  await client?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('The server and its tools', () => {
  it('Every tool is listed with what it does to the data', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
    for (const t of tools) expect(t.description!.length, t.name).toBeGreaterThan(40);
    const hints = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    expect(hints.get_overview).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(hints.tag_runs).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(hints.delete_segment).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it('Every tool’s fields are described as Claude’s API takes them', async () => {
    // The API reads JSON Schema 2020-12 and leaves out a tool whose schema it refuses: a pair written as a list under items was one.
    const sdk = createRequire(createRequire(import.meta.url).resolve('@modelcontextprotocol/sdk/client/index.js'));
    const Ajv2020 = sdk('ajv/dist/2020.js').default;
    for (const { name, inputSchema } of (await client.listTools()).tools) {
      const { $schema: _, ...schema } = inputSchema as Record<string, unknown>;
      expect(() => new Ajv2020({ strict: false }).compile(schema), name).not.toThrow();
      expect(Object.keys(schema).filter((k) => ['anyOf', 'oneOf', 'allOf'].includes(k)), name).toEqual([]);
      expect(name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    }
  });

  it('A field a tool does not know is refused, not passed over', async () => {
    expect(await refused('get_plan', { nope: 1 })).toContain('nope');
    expect(await refused('set_day_note', { day: '2026-02-30', text: 'x' })).toContain('no such day');
  });

  it('The tools that read change nothing the runner entered', async () => {
    const before = entered();
    const runs = await index();
    const last = runs[runs.length - 1].id;
    const segment = (await call('list_segments')).segments[0].id;
    const args: Record<string, Record<string, unknown>> = {
      get_run: { id: last }, get_run_series: { id: last }, get_segment: { segment }, compare_segments: { segments: [segment] }, compare_groups: { segment, a: { to: '2020-01-01' }, b: {} }, find_similar: { run: last, from_s: 300, to_s: 900 }, what_if: { weeks: [100] },
      view_comparison: { segments: [segment] }, view_run: { id: last },
      get_fitness: { sections: ['models', 'form', 'weeks', 'intensity', 'markers', 'efforts', 'efficiency', 'pace_at_hr', 'vo2max'] },
    };
    for (const t of TOOLS.filter((x) => x.kind === 'read')) expect(await call(t.name, args[t.name]), t.name).toBeTruthy();
    expect(entered()).toEqual(before);
  });
});

describe('Reading', () => {
  it('The overview and the search count the runs the folder holds', async () => {
    const runs = await index();
    const o = await call('get_overview');
    expect(o.data.runs).toBe(runs.length);
    expect(o.today).toBe(todayDay());
    const from = dayAfter(todayDay(), -30);
    const month = runs.filter((r) => dayOfTime(r.startTime) >= from);
    const found = await call('search_runs', { filter: { from }, limit: 5 });
    expect(found.found).toBe(month.length);
    expect(found.total_km).toBeCloseTo(month.reduce((n, r) => n + r.distance, 0) / 1000, 0);
    expect(await refused('search_runs', { filter: { by: { colour: { in: ['red'] } } } })).toContain('colour');
    expect(await refused('get_run', { id: 'nope' })).toContain('search_runs');
  });

  it('A week of the Log is given whole, whatever day it is asked from', async () => {
    const day = dayAfter(mondayOfDay(todayDay()), -11);   // a Thursday
    const monday = mondayOfDay(day), runs = (await index()).filter((r) => { const d = dayOfTime(r.startTime); return d >= monday && d <= dayAfter(monday, 6); });
    const weeks = await call('get_log', { from: day, to: day }) as { week_from: string; runs: number }[];
    expect(weeks.map((w) => [w.week_from, w.runs])).toEqual([[monday, runs.length]]);
  });

  it('Statistics sum what the runs hold, in a table or in plain numbers', async () => {
    const runs = await index();
    const raw: string = await call('get_statistics', { rows: [], values: ['distance.sum', 'runs.count'], raw: true });
    const total = runs.reduce((n, r) => n + r.distance, 0);
    expect(raw).toContain(String(runs.length));
    expect(raw.split(/[\n,]/).map(Number).some((v) => Math.abs(v - total) < 1 || Math.abs(v - total / 1000) < 0.1)).toBe(true);
    const shoes: string = await call('get_statistics', { rows: ['shoes'], values: ['distance.sum'] });
    for (const s of new Set(runs.map((r) => r.shoes).filter(Boolean))) expect(shoes).toContain(s!);
    expect(await refused('get_statistics', { values: ['distance.last'] })).toContain('distance.sum');
    expect(await refused('get_statistics', { rows: ['colour'] })).toContain('workoutType');
  });

  it('An effort\'s pace reads as a pace', async () => {
    const { segments } = await call('list_segments');
    const s = segments.find((x: any) => x.efforts > 5);
    const rows: string[] = (await call('get_segment', { segment: s.id, metrics: ['speed'] })).efforts.split('\n').slice(1);
    for (const r of rows) { const [, m, sec] = /,(\d+):(\d\d) \/km,/.exec(r)!; expect(Number(m) * 60 + Number(sec)).toBeGreaterThan(150); }
  });

  it('What if: a faster effort raises the critical speed, a rest lifts the form', async () => {
    const r = await call('what_if', { efforts: [{ minutes: 15, pace_s_per_km: 175 }], weeks: [100, 20] });
    const s = (p: string) => { const [m, x] = p.split(' ')[0].split(':').map(Number); return m * 60 + x; };
    expect(s(r.efforts.then.critical_speed)).toBeLessThan(s(r.efforts.now.critical_speed));
    expect(r.weeks.weeks[1].form_after).toBeGreaterThan(r.weeks.weeks[0].form_after);
    expect(await refused('what_if', {})).toContain('efforts');
    expect(await refused('what_if', { efforts: [{ minutes: 5 }] })).toContain('two of');
  });

  it('Two groups of a segment are set against each other, a run in both left out', async () => {
    const { segments } = await call('list_segments');
    const s = segments.find((x: any) => x.runs > 12).id;
    const middle = dayAfter(todayDay(), -45);
    const r = await call('compare_groups', { segment: s, a: { to: middle }, b: { from: dayAfter(middle, -14) }, names: ['before', 'after'] });
    expect(r.metrics[0].a.name).toBe('before');
    expect(r.metrics[0].a.runs + r.metrics[0].b.runs).toBeGreaterThan(0);
    const trend = await call('compare_segments', { segments: [s], metrics: ['heartRate'], evened: true });
    expect(trend[0].metrics[0].series.length).toBeGreaterThan(0);
    expect(await refused('compare_segments', { segments: [s], metrics: ['colour'] })).toContain('heartRate');
    expect(await refused('compare_segments', { segments: ['nope'] })).toContain('list_segments');
  });
});

describe('Analysing as in the app', () => {
  const rows = (text: string) => { const [head, ...lines] = text.split('\n').map((l) => l.split(',')); return lines.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i]]))); };
  const segmentOf = async (least = 12) => (await call('list_segments')).segments.find((x: any) => x.runs > least).id as string;

  it('The guide names the tools there are, the fields there are, and nothing else', async () => {
    const guide: string = await call('get_guide');
    expect(INSTRUCTIONS).toContain('get_guide');
    const tools = new Set(TOOLS.map((t) => t.name));
    const named = new Set(`${guide}\n${INSTRUCTIONS}`.match(/\b(?:get|list|save|view|compare|find|search|what|set|delete)_[a-z_]+\b/g));
    expect([...named].filter((n) => !tools.has(n))).toEqual([]);
    // Every tool made for analysing is in it.
    for (const t of ['view_comparison', 'compare_segments', 'compare_groups', 'view_run', 'get_run', 'find_similar', 'get_statistics', 'get_fitness', 'what_if', 'get_pace_curve', 'get_log']) expect(named, t).toContain(t);
    const fields = (await call('list_fields')).filter_dimensions.map((l: string) => l.split(' ')[0]);
    for (const f of ['shoes', 'temperature', 'device', 'heartRateSource', 'form', 'load7']) { expect(guide).toContain(f); expect(fields).toContain(f); }
    const part: string = await call('get_guide', { topic: 'pitfalls' });
    expect(part.length).toBeLessThan(guide.length);
    expect(guide).toContain(part);
  });

  it('A segment over time: its efforts as get_segment gives them, gathered by month on demand', async () => {
    const segment = await segmentOf();
    const efforts = rows((await call('get_segment', { segment, metrics: ['heartRate'] })).efforts);
    const v = await call('view_comparison', { segments: [segment], metrics: ['heartRate'], evened: false });
    const points = rows(v.points);
    expect(v.comparison).toMatchObject({ view: 'time', metrics: ['heartRate'], evened_to_one_pace: false });
    const withHr = efforts.filter((e) => e.heartRate);
    expect(points.length).toBe(withHr.length);
    expect(Number(points[0]['heartRate (bpm)'])).toBeCloseTo(parseFloat(withHr[0].heartRate), 0);
    const months = await call('view_comparison', { segments: [segment], metrics: ['heartRate'], evened: false, resolution: 'month' });
    const by = rows(months.points);
    expect(by.reduce((n, p) => n + Number(p.efforts), 0)).toBe(points.length);
    const first = points.filter((p) => p.when.startsWith(by[0].when)).map((p) => Number(p['heartRate (bpm)']));
    expect(Number(by[0]['heartRate (bpm)'])).toBeCloseTo(first.reduce((a, b) => a + b, 0) / first.length, 0);
    // The weeks by their Mondays.
    const weeks = rows((await call('view_comparison', { segments: [segment], metrics: ['heartRate'], resolution: 'week' })).points);
    for (const w of weeks) { const day = w.when.replace('week of ', ''); expect(mondayOfDay(day)).toBe(day); }
  });

  it('Split by shoes and by a value cut in two, as a distribution and one metric against another', async () => {
    const segment = await segmentOf();
    const shoes = await call('view_comparison', { segments: [segment], metrics: ['heartRate'], view: 'dist', series_by: 'shoes' });
    expect(shoes.series.length).toBeGreaterThan(1);
    expect(shoes.points).toBeUndefined();
    const one = shoes.series[0];
    const bins = rows(shoes.distribution);
    expect(bins.reduce((n, b) => n + Number(b[`${one.name}: efforts`]), 0)).toBe(one.efforts);
    const warm = await call('view_comparison', { segments: [segment], metrics: ['speed', 'heartRate'], view: 'rel', series_by: 'temperature', split_at: 5 });
    expect(warm.series.map((s: any) => s.name)).toEqual(['Temperature under 5 °C', 'Temperature 5 °C or more']);
    expect(Math.abs(warm.relation.correlation)).toBeLessThanOrEqual(1);
    expect(warm.comparison.evened_to_one_pace).toBe(false);
    const heat = await call('view_comparison', { segments: [segment], metrics: ['speed', 'heartRate'], view: 'dist', bins: 10 });
    expect(rows(heat.heatmap).reduce((n, c) => n + Number(c.points), 0)).toBe(heat.series[0].points);
    expect(await refused('view_comparison', { segments: [segment], series_by: 'colour' })).toContain('shoes');
    expect(await refused('view_comparison', { segments: [segment], series_by: 'shoes', split_at: 3 })).toContain('field of numbers');
    expect(await refused('view_comparison', { segments: [segment], view: 'rel', metrics: ['speed'] })).toContain('two metrics');
    expect(await refused('view_comparison', { runs: [(await index())[0].id], series_by: 'shoes' })).toContain('segment');
    expect(await refused('view_comparison', {})).toContain('segments or runs');
    expect(await refused('view_comparison', { saved: 'nope' })).toContain('list_saved');
  });

  it('Runs whole beside a segment, and every metric the app compares', async () => {
    const run = (await index()).at(-1)!;
    const v = await call('view_comparison', { segments: [await segmentOf()], runs: [run.id], metrics: ['speed', 'hrDrift'] });
    expect(v.series).toHaveLength(2);
    expect(v.series[1]).toMatchObject({ id: run.id, points: 1, runs: 1, metrics: { speed: { points: 1 }, hrDrift: { points: 1 } } });
    const [, m, sec] = /^(\d+):(\d\d) \/km$/.exec(v.series[1].metrics.speed.mean)!;
    expect(Math.abs(Number(m) * 60 + Number(sec) - 1000 / run.avgSpeed)).toBeLessThan(6);
    expect(v.points).toContain(run.id);
    expect(v.comparison.metrics).toEqual(['speed', 'hrDrift']);
  });

  it('A saved comparison opens by its id, looked at another way without changing it', () => andBack(async () => {
    const segment = await segmentOf();
    const c = (await call('save_comparison', { name: 'Shoes', segments: [segment], metrics: ['heartRate'], view: 'dist', series_by: 'shoes' })).result;
    const v = await call('view_comparison', { saved: c.id });
    expect(v.comparison).toMatchObject({ name: 'Shoes', view: 'dist', metrics: ['heartRate'] });
    expect(v.series.length).toBeGreaterThan(1);
    const items = await call('view_comparison', { saved: c.id, view: 'time', series_by: 'items' });
    expect(items.comparison.view).toBe('time');
    expect(items.series).toHaveLength(1);
    expect((await call('view_comparison', { saved: c.id })).comparison.view).toBe('dist');
    // Its segment deleted: what is gone is said, with nothing left the comparison is refused.
    await call('delete_segment', { segment });
    if (!(await call('list_segments')).suggested.some((s: any) => s.id === segment)) expect(await refused('view_comparison', { saved: c.id })).toContain('no longer there');
  }));

  it('A run looked into: its laps, the time at each value, the moments at given values', async () => {
    const intervals = (await index()).filter((r) => r.workoutType === 'intervals' && r.laps > 5).at(-1)!;
    const laps = await call('view_run', { id: intervals.id, view: 'laps', metrics: ['speed', 'heartRate'], lap_end: true });
    const each = rows(laps.laps);
    expect(each).toHaveLength(intervals.laps);
    const mean = (part: string) => { const v = each.filter((l) => l.part === part).map((l) => Number(l['speed (s/km)'])); return v.reduce((a, b) => a + b, 0) / v.length; };
    expect(mean('work')).toBeLessThan(mean('rest'));
    expect(each.some((l) => Number(l.heart_rate_fell_in_the_first_minute_bpm) > 0)).toBe(true);
    const dist = await call('view_run', { id: intervals.id, view: 'dist', metrics: ['heartRate'] });
    const seconds = rows(dist.distribution.heartRate.time);
    expect(seconds.reduce((n, b) => n + Number(b.share_percent), 0)).toBeCloseTo(100, -1);
    const high = Number(seconds[Math.floor(seconds.length / 2)].heartRate_from);
    const kept = await call('view_run', { id: intervals.id, where: { heartRate: { min: high, max: null } } });
    expect(parseFloat(kept.selection.metrics.heartRate.min)).toBeGreaterThanOrEqual(high);
    const rel = await call('view_run', { id: intervals.id, view: 'rel', metrics: ['speed', 'heartRate'], from_s: 300 });
    expect(Math.abs(rel.relation.correlation)).toBeLessThanOrEqual(1);
    expect(await refused('view_run', { id: intervals.id, view: 'rel', metrics: ['speed'] })).toContain('two metrics');
    expect(await refused('view_run', { id: intervals.id, metrics: ['colour'] })).toContain('heartRate');
    expect(await refused('view_run', { id: intervals.id, where: { heartRate: { min: 400, max: null } } })).toContain('No moment');
    expect(await refused('view_run', { id: intervals.id, from_s: 900, to_s: 300 })).toContain('ends before');
  });
});

describe('Changes', () => {
  it('A change is made at once, kept, and taken back whole; an undo is itself undone', () => andBack(async () => {
    const day = todayDay();
    const marker = await readOutside(folder);
    const { change } = await call('set_day_note', { day, text: 'Ill today' });
    expect(await readOutside(folder)).not.toBe(marker);
    expect(fs.existsSync(path.join(folder.root, PATHS.lock))).toBe(false);
    const note = async () => (await call('get_overview')).notes_of_days?.[day];
    expect(await note()).toBe('Ill today');
    const undo = await call('undo');
    expect(undo.done).toContain('Ill today');
    expect(await note()).toBeUndefined();
    expect(await refused('undo', { change })).toContain('undone already');
    await call('undo', { change: undo.change });
    expect(await note()).toBe('Ill today');
    await call('set_day_note', { day, text: 'Better' });
    // The first change is no longer the last word on the file: taken back only when asked to take the later one too.
    expect(await refused('undo', { change })).toContain('force');
  }));

  it('A change that fails half-way leaves the files as they were', async () => {
    const before = entered();
    expect(await refused('change_settings', { fitness_days: 50, check_thresholds: { nope: 1 } })).toContain('nope');
    expect(entered()).toEqual(before);
  });

  it('Runs are tagged and found by it, the dictionary grown', () => andBack(async () => {
    const id = (await index())[3].id;
    await call('save_tag', { kind: 'Surface', values: ['road'] });
    const r = await call('tag_runs', { ids: [id], title: 'River loop', workout_type: 'fartlek', tags: { surface: 'sand' }, note: 'windy', shoes: null });
    expect(r.done).toContain('sand');
    const found = await call('search_runs', { filter: { by: { title: { contains: 'river loop' } } } });
    expect(found.runs.map((x: any) => x.id)).toEqual([id]);
    expect(found.runs[0]).toMatchObject({ workout_type: 'fartlek', note: 'windy' });
    await call('save_tag', { kind: 'surface', rename_kind_to: 'Ground', rename_value: { from: 'sand', to: 'beach' } });
    expect((await index()).find((x) => x.id === id)!.tags).toEqual({ [Object.keys((await index()).find((x) => x.id === id)!.tags!)[0]]: 'beach' });
    expect(await refused('delete_tag', { kind: 'workoutType' })).toContain('built in');
    await call('delete_tag', { kind: 'Ground', value: 'road' });
    await call('delete_tag', { kind: 'Ground' });
    expect((await index()).find((x) => x.id === id)!.tags ?? {}).toEqual({});
    expect(await refused('tag_runs', { ids: [id], shoes: 'No such pair' })).toContain('in the gear');
    expect(await refused('tag_runs', { ids: ['nope'], note: 'x' })).toContain('nope');
  }));

  it('A slip in the settings of Motion, made by hand, does not refuse the others: they are as not set, as in the app', async () => {
    const file = path.join(folder.root, PATHS.motionSettings);
    fs.writeFileSync(file, '{ "heightCm": 170,, }');
    try {
      await andBack(async () => {
        const shown = await call('get_settings');
        expect(shown.motion).toMatchObject({ height_cm: null, person_certainty_percent: 30 });
        expect(shown.gear.length).toBeGreaterThan(0);
        await call('change_settings', { motion: { height_cm: 180 } });
        expect((await call('get_settings')).motion.height_cm).toBe(180);
      });
    } finally { fs.rmSync(file); }
  });

  it('The measurements and the model set the loads', () => andBack(async () => {
    const loads = async () => (await index()).reduce((n, r) => n + (r.load ?? 0), 0);
    const before = await loads();
    await call('set_measurement', { day: '2020-01-01', kind: 'maxHr', value: 190 });
    await call('set_measurement', { day: todayDay(), kind: 'weight', value: 70.5, note: 'morning' });
    expect(await refused('set_measurement', { day: todayDay(), kind: 'weight', value: 700 })).toContain('25');
    expect(await refused('set_measurement', { day: todayDay(), kind: 'zones' })).toContain('boundaries');
    await call('set_measurement', { day: todayDay(), kind: 'zones', zones: { metric: 'heartRate', boundaries: [120, 140, 155, 170] } });
    await call('change_settings', { load_model: 'trimpEdwards', foot_pod_correction: false, check_thresholds: { 'coverage.0': 85 }, better: { cadence: 'higher' }, zones: { cadence: [180, 160, 170] }, bin_widths: { heartRate: 2 }, log_shows: { plan: false }, run_figures: ['distance', 'pace'] });
    expect(await loads()).not.toBeCloseTo(before, 0);
    const s = await readSettings(folder);
    expect(s.performance).toMatchObject({ load: 'trimpEdwards', thresholds: { 'coverage.0': 0.85 } });
    expect(s.zones.cadence).toEqual([160, 170, 180]);
    expect(s.directions).toMatchObject({ cadence: 'higher' });
    const shown = await call('get_settings');
    expect(shown.screens).toMatchObject({ run_figures: ['distance', 'pace'], bin_widths: { heartRate: 2 }, log_shows: { plan: false } });
    expect(shown.motion).toMatchObject({ height_cm: null, person_certainty_percent: 30 });
    await call('change_settings', { motion: { height_cm: 178, person_certainty_percent: 20 } });
    await call('change_settings', { motion: { every_nth_frame: 2 } });
    await call('change_settings', { motion: { score: { 'cadence.from': 175, 'weight.Posture': 0, 'lean.to': 10 } } });
    await call('change_settings', { motion: { score: { 'lean.to': null } } });
    const { score, ...motion } = (await call('get_settings')).motion;
    expect(score.filter((f: { own?: boolean }) => f.own).map((f: { key: string; value: number }) => [f.key, f.value])).toEqual([['weight.Posture', 0], ['cadence.from', 175]]);
    expect(await refused('change_settings', { motion: { score: { 'cadence.from': 190 } } })).toContain('cannot be used');
    expect(await refused('change_settings', { motion: { score: { speed: 1 } } })).toContain('speed');
    expect(motion).toEqual({ height_cm: 178, camera: 'auto', leg: 'auto', every_nth_frame: 2, person_certainty_percent: 20, whole_run_picture: false, depth_map: false });
    expect(await refused('change_settings', { zones: { heartRate: [120] } })).toContain('set_measurement');
    expect(await refused('change_settings', {})).toContain('Name a setting');
    await call('delete_measurement', { day: todayDay(), kind: 'weight' });
    expect(await refused('delete_measurement', { day: todayDay(), kind: 'weight' })).toContain('No weight');
  }));

  it('Gear is added, renamed and deleted', () => andBack(async () => {
    const { result } = await call('save_gear', { type: 'shoes', name: 'New pair', from: todayDay() });
    await call('save_gear', { id: result.id, name: 'Newer pair' });
    expect((await call('get_settings')).gear.map((g: any) => g.name)).toContain('Newer pair');
    expect(await refused('save_gear', { type: 'shoes', name: 'newer PAIR', from: todayDay() })).toContain('already');
    expect(await refused('save_gear', { id: result.id, to: '2020-01-01' })).toContain('before the first');
    expect(await refused('save_gear', { name: 'x' })).toContain('takes a type');
    await call('delete_gear', { id: result.id });
    expect(await refused('delete_gear', { id: result.id })).toContain('No gear');
  }));
});

describe('Segments', () => {
  it('A segment is tried, kept, changed and deleted', () => andBack(async () => {
    const rule = { stretch: { type: 'fastest', kind: 'distance', target: 3000 }, measures: [{ metric: 'heartRate', on: 'avg', min: 140, max: null }] };
    const tried = await call('save_segment', { ...rule, preview: true });
    const { segment, change } = await call('save_segment', { ...rule, name: 'Hard 3k' });
    expect(change).toBeTruthy();
    expect(segment).toMatchObject({ name: 'Hard 3k', efforts: tried.efforts });
    const narrower = await call('save_segment', { id: segment.id, runs: { by: { workoutType: { in: ['tempo'] } } } });
    expect(narrower.segment.name).toBe('Hard 3k');
    expect(narrower.segment.efforts).toBeLessThan(segment.efforts);
    // What was not named stayed.
    expect((await call('get_segment', { segment: segment.id })).measures).toEqual(rule.measures);
    expect(await refused('save_segment', { id: 'nope' })).toContain('nope');
    expect(await refused('save_segment', {})).toContain('stretch');
    expect(await refused('save_segment', { stretch: { type: 'span', kind: 'time', from: 60, to: 30 } })).toContain('before it begins');
    await call('delete_segment', { segment: segment.id });
    expect((await call('list_segments')).segments.map((s: any) => s.id)).not.toContain(segment.id);
  }));

  it('A part of a run is kept as the same route, and a suggestion is answered', () => andBack(async () => {
    const run = (await index()).find((r) => r.workoutType === 'easy')!.id;
    const found = await call('find_similar', { run, from_s: 300, to_s: 900 });
    expect(found.part.run).toBe(run);
    const { segment } = await call('save_segment', { like: { run, from_s: 300, to_s: 900, as: 'profile' }, name: 'Like this' });
    expect(segment.name).toBe('Like this');
    const { suggested } = await call('list_segments');
    await call('answer_suggestion', { suggestion: suggested[0].id, answer: 'dismiss' });
    const after = await call('list_segments');
    expect(after.suggested.map((s: any) => s.id)).not.toContain(suggested[0].id);
    expect(await refused('answer_suggestion', { suggestion: suggested[0].id, answer: 'keep' })).toContain('No suggestion');
  }));
});

describe('The plan', () => {
  const steps = [{ kind: 'warmup', target: 'time', value: 600 }, { repeat: 4, steps: [{ kind: 'run', target: 'distance', value: 1000, intensity: { metric: 'pace', zone: 4 } }, { kind: 'recovery', target: 'time', value: 120 }] }];
  const far = dayAfter(todayDay(), 300);

  it('A workout is planned from today on, moved, copied, edited and taken off', () => andBack(async () => {
    expect(await refused('schedule_workout', { day: dayAfter(todayDay(), -1), workout: { name: 'Late', sections: steps } })).toContain('gone by');
    const { result } = await call('schedule_workout', { day: far, workout: { name: 'Kilometres', sections: steps }, keep_in_library: true });
    const { id } = result.planned;
    expect(result.planned.workout.estimate).toMatch(/km/);
    await call('change_scheduled', { id, move_to: dayAfter(far, 1), workout: { description: 'On the track' } });
    let p = (await readPlan(folder)).schedule.find((x) => x.id === id)!;
    expect(p).toMatchObject({ day: dayAfter(far, 1), workout: { name: 'Kilometres', description: 'On the track', sections: steps } });
    expect(await refused('change_scheduled', { id, move_to: dayAfter(todayDay(), -2) })).toContain('gone by');
    const copy = (await call('change_scheduled', { id, copy_to: far })).result.planned;
    expect(copy.id).not.toBe(id);
    await call('delete_scheduled', { ids: [id, copy.id] });
    p = (await readPlan(folder)).schedule.find((x) => x.id === id)!;
    expect(p).toBeUndefined();
    expect(await refused('schedule_workout', { day: far, workout: { name: 'Empty' } })).toContain('steps');
  }));

  it('A training plan is written, put on the calendar and taken off', () => andBack(async () => {
    const lib = (await call('save_workout', { workout: { name: 'Easy', sections: [{ kind: 'run', target: 'time', value: 2400 }] } })).result.workout.id;
    const { result } = await call('save_training_plan', { name: 'Two weeks', days: [{ day: 2, workouts: [{ library_id: lib }] }, { day: 9, workouts: [{ name: 'Kilometres', sections: steps }] }] });
    expect(result.plan).toMatchObject({ weeks: 2, by_week: [{ week: 1, workouts: 1 }, { week: 2, workouts: 1 }] });
    const id = result.plan.id;
    await call('save_training_plan', { id, keep_other_days: true, days: [{ day: 4, workouts: [{ library_id: lib }] }] });
    expect(await refused('save_training_plan', { id, weeks: 1, keep_other_days: true })).toContain('week 2');
    // Its last week holds the race.
    const applied = (await call('apply_training_plan', { id, race_day: far })).result;
    expect(applied).toMatchObject({ from: dayAfter(mondayOfDay(far), -7), workouts: 3 });
    expect(await refused('apply_training_plan', { id, race_day: far })).toContain('replace');
    await call('apply_training_plan', { id, race_day: far, replace: true });
    const file = await readPlan(folder);
    const on = file.applied.filter((a) => a.plan === id);
    expect(on).toHaveLength(1);
    expect(file.schedule.filter((p) => p.applied === on[0].id).map((p) => p.day)).toEqual([1, 3, 8].map((d) => dayAfter(applied.from, d)));
    await call('remove_applied_plan', { applied: on[0].id });
    expect((await readPlan(folder)).schedule.some((p) => p.applied === on[0].id)).toBe(false);
    await call('delete_training_plan', { id });
    await call('delete_workout', { id: lib });
    expect(await refused('delete_workout', { id: lib })).toContain(lib);
  }));

  it('This week\'s plan leaves the days gone by as they are', () => andBack(async () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ day: i + 1, workouts: [{ name: `Day ${i + 1}`, minutes: 30, sport: 'strength' }] }));
    const { result } = await call('save_training_plan', { name: 'Every day', days });
    const r = (await call('apply_training_plan', { id: result.plan.id, from: todayDay(), replace: true })).result;
    const put = (await readPlan(folder)).schedule.filter((p) => p.applied === r.applied);
    expect(put.every((p) => p.day >= todayDay())).toBe(true);
    expect(put.length + (r.left_out_gone_by ?? 0)).toBe(7);
  }));

  it('A session run in laps becomes a workout', () => andBack(async () => {
    const run = (await index()).find((r) => r.workoutType === 'intervals')!;
    const made = await call('save_workout', { from_run: run.id });
    expect(made.result.workout.sections.length).toBeGreaterThan(1);
    await call('save_workout', { starters: true });
    expect(await refused('save_workout', {})).toContain('one of');
  }));
});

describe('What is saved for the app', () => {
  it('Comparisons, pivots and the Dashboard', () => andBack(async () => {
    const segment = (await call('list_segments')).segments[0].id;
    const c = (await call('save_comparison', { name: 'Mine', segments: [segment], metrics: ['speed', 'heartRate'], view: 'rel', resolution: 'month' })).result;
    await call('save_comparison', { id: c.id, description: 'Pace against heart rate' });
    const p = (await call('save_pivot', { suggestion: 'weekly' })).result;
    const own = (await call('save_pivot', { name: 'Shoes', rows: ['shoes'], values: ['distance.sum'], chart: 'distance.sum' })).result;
    const saved = await call('list_saved');
    expect(saved.comparisons.find((x: any) => x.id === c.id)).toMatchObject({ name: 'Mine', description: 'Pace against heart rate', metrics: ['speed', 'heartRate'], view: 'rel' });
    expect(saved.suggested_pivots.map((x: any) => x.suggestion)).not.toContain('weekly');
    expect(await call('get_statistics', { saved: own.id })).toContain('Distance');
    await call('set_dashboard', { tiles: [{ kind: 'today' }, { kind: 'saved-pivot', ref: p.id, size: 2 }, { kind: 'analysis', ref: c.id }, { kind: 'perf', ref: 'load/form' }] });
    expect((await call('get_dashboard')).tiles.map((t: any) => [t.kind, t.size])).toEqual([['today', 1], ['saved-pivot', 2], ['analysis', 3], ['perf', 3]]);
    expect(await refused('set_dashboard', { tiles: [{ kind: 'segment', ref: 'nope' }] })).toContain('nope');
    expect(await refused('set_dashboard', { tiles: [{ kind: 'today' }, { kind: 'today' }] })).toContain('twice');
    await call('delete_saved', { id: c.id });
    await call('delete_saved', { id: own.id });
    expect(await refused('delete_saved', { id: c.id })).toContain(c.id);
    await call('set_dashboard', { reset: true });
  }));
});

describe('The folder on disk', () => {
  it('New FIT files are copied in and imported once', async () => {
    const other = new DiskFolder(path.join(dir, 'fresh'));
    fs.mkdirSync(other.root);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const c = new Client({ name: 'fresh', version: '1' });
    await Promise.all([createServer(other).connect(b), c.connect(a)]);
    const ask = async (name: string, args = {}) => { const r = await c.callTool({ name, arguments: args }) as any; return { error: !!r.isError, said: r.content[0].text as string }; };
    // A folder never imported: nothing is written by a look at it.
    expect((await ask('get_overview')).said).toContain('never imported');
    expect(fs.readdirSync(other.root)).toEqual([]);
    const from = fs.readdirSync(path.join(folder.root, 'fit')).filter((f) => f.endsWith('.fit')).slice(0, 2).map((f) => path.join(folder.root, 'fit', f));
    expect(JSON.parse((await ask('import_runs', { copy_from: from })).said)).toMatchObject({ copied: 2, imported: 2 });
    expect(JSON.parse((await ask('import_runs', { copy_from: from })).said)).toMatchObject({ copied: 0, already_there: 2, imported: 0 });
    expect((await ask('import_runs', { copy_from: ['relative.fit'] })).error).toBe(true);
    expect((await ask('import_runs', { copy_from: [path.join(dir, 'none.fit')] })).error).toBe(true);
    expect(JSON.parse((await ask('recompute')).said)).toMatchObject({ imported: 2 });
    await writeJson(other, PATHS.manifest, { ...(await readJson<object>(other, PATHS.manifest)), algorithmVersion: ALGORITHM_VERSION + 1 });
    const newer = await ask('set_day_note', { day: todayDay(), text: 'x' });
    expect(newer).toMatchObject({ error: true });
    expect(newer.said).toContain('newer version');
    await c.close();
  });

  it('While another program has a part of the runs written, a reading waits for them all, and says so when it takes long', async () => {
    const other = new DiskFolder(path.join(dir, 'half'));
    const files = fs.readdirSync(path.join(folder.root, 'fit')).filter((f) => f.endsWith('.fit')).slice(0, 2);
    fs.mkdirSync(path.join(other.root, 'fit'), { recursive: true });
    fs.copyFileSync(path.join(folder.root, 'fit', files[0]), path.join(other.root, 'fit', files[0]));
    await importFolder(other);
    fs.copyFileSync(path.join(folder.root, 'fit', files[1]), path.join(other.root, 'fit', files[1]));
    const lock = (until: number) => writeJson(other, PATHS.lock, { by: 'app', id: 'x', until });
    await lock(Date.now() + 60_000);
    const count = (w: Workspace) => w.read(async () => (await w.runs()).length);
    await expect(count(new Workspace(other, null, 50))).rejects.toThrow(/importing or computing.*1 FIT files/s);
    const waiting = count(new Workspace(other));
    await importFolder(other);
    await lock(0);
    expect(await waiting).toBe(2);
  });

  it('No path leads out of the folder, and a file is written whole or not at all', async () => {
    await expect(folder.readText('../secret.txt')).rejects.toThrow('Outside');
    await expect(folder.writeText('a/../../x', 'x')).rejects.toThrow('Outside');
    await expect(folder.remove('')).rejects.toThrow('never removed');
    expect(await folder.readText('nowhere/x.json')).toBeNull();
    expect(await folder.list('nowhere')).toEqual([]);
    const spare = new DiskFolder(path.join(dir, 'spare'));
    await spare.writeText('a/b.json', '1');
    fs.mkdirSync(path.join(spare.root, 'c.json'));
    await expect(spare.writeText('c.json', 'x')).rejects.toThrow();
    expect(fs.readdirSync(spare.root).sort()).toEqual(['a', 'c.json']);
  });
});

describe('An intensity asked as a pair', () => {
  it('Low and high, kept by each tool that takes a workout; one number or three refused', async () => {
    const workout = { name: 'Pairs', sections: [
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'pace', range: [240, 250] } },
      { repeat: 3, steps: [{ kind: 'run', target: 'distance', value: 1000, intensity: { metric: 'hr', percent: [90, 95] } }] },
    ] };
    const kept = [{ intensity: { range: [240, 250] } }, { steps: [{ intensity: { percent: [90, 95] } }] }];
    const day = dayAfter(todayDay(), 9);
    await andBack(async () => {
      await call('save_workout', { workout });
      await call('schedule_workout', { day, workout });
      const id = (await readPlan(folder)).schedule.find((p) => p.day === day && p.workout.name === 'Pairs')!.id;
      await call('change_scheduled', { id, workout: { ...workout, name: 'Pairs again' } });
      await call('save_training_plan', { name: 'Pairs', weeks: 1, days: [{ day: 1, workouts: [workout] }] });
      const plan = await readPlan(folder);
      expect(plan.library.find((w) => w.name === 'Pairs')!.sections).toMatchObject(kept);
      expect(plan.schedule.find((p) => p.id === id)!.workout).toMatchObject({ name: 'Pairs again', sections: kept });
      expect(plan.plans.find((p) => p.name === 'Pairs')!.days[0].workouts[0].sections).toMatchObject(kept);
    });
    for (const range of [[240], [240, 250, 260]]) await refused('schedule_workout', { day, workout: { name: 'x', sections: [{ kind: 'run', target: 'time', value: 600, intensity: { metric: 'pace', range } }] } });
  });
});
