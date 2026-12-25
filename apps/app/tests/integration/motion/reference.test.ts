/** The arithmetic and the results of real runs have to stay what they were when they were checked. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'vitest';
import { type Calibration, type GaitOptions, type PoseFrame, analyseGait, calibrate, contactsOf, findPeaks, fixed, JOINT_NAMES, percentile, prominenceOf, report, round, savgol, std } from '@isostride/core/motion';
import { REFERENCE, reference, same } from './reference';

const { signals, roundings }: {
  signals: {
    y: number[]; distance: number; prominence: number; height: number; window: number; peaks: number[];
    prominences: number[]; left: number[]; right: number[]; smooth: number[]; percentiles: number[]; std: number;
  }[];
  roundings: { value: number; texts: string[]; numbers: number[] }[];
} = reference('numbers');
const skeletons: { name: string; options: GaitOptions; poses: PoseFrame[]; calibration: Calibration }[] = reference('skeletons');

test('signal functions as in NumPy and SciPy', () => {
  for (const s of signals) {
    const at = `signal of ${s.y.length}`, peaks = findPeaks(s.y, s);
    same(peaks, s.peaks, `${at}, peaks`);
    same(peaks.map(p => prominenceOf(s.y, p).prominence), s.prominences, `${at}, prominences`);
    same(savgol(s.y, s.window), s.smooth, `${at}, smoothing`);
    same([5, 10, 50, 90, 95].map(q => percentile(s.y, q)), s.percentiles, `${at}, percentiles`);
    same(std(s.y), s.std, `${at}, deviation`);
  }
});

test('half way values are rounded to the even neighbour', () => {
  for (const { value, texts, numbers } of roundings) {
    assert.deepEqual([0, 1, 2, 3].map(d => fixed(value, d)), texts, String(value));
    same([0, 1, 2, 3].map(d => round(value, d)), numbers, String(value), 0);
  }
});

for (const c of skeletons) {
  test(`limbs measured as checked: ${c.name}`, () => same(calibrate(c.poses, c.options.width), c.calibration, 'calibration'));
}

/**
 * The results were kept while a 3D model was made too. What only it gave is left out: its own columns, the places of the joints in it,
 * and from the front the angles of the joints.
 */
const OF_MODEL = /^(measurement_method|focal_length_px|pnp_success_rate)$/;
const OF_MODEL_FROM_THE_FRONT = /^((knee|hip|ankle|arm)_(angle|swing)_(left|right)|thigh_separation|[kha][LR]|arm[LR]|asw[LR]|tsep)$/;
const joints = new Set<string>(JOINT_NAMES);
function withoutModel(results: Record<string, unknown>): unknown {
  return Object.fromEntries(Object.entries(results).map(([name, result]) => {
    const gone = (key: string) => OF_MODEL.test(key) || (name.endsWith('front') && OF_MODEL_FROM_THE_FRONT.test(key));
    const table = ([head, ...lines]: string[]) => lines.map(line => {
      const cells = [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(m => m[1]);
      return Object.fromEntries(head.split(',').map((column, i) => [column, cells[i]]).filter(([column]) => !gone(column)));
    });
    return [name, JSON.parse(JSON.stringify(result), (key, value) =>
      gone(key) ? undefined : joints.has(key) ? value.slice(0, 3) : key === 'tables' ? { frames: table(value.frames), run: table(value.run) } : value)];
  }));
}

/** They were kept with other words too: the lean was aimed at from 6 degrees, though it has all the points from 5, and praised below that. */
function inWordsOfNow(results: Record<string, { evaluation: { categories: { rows: { note: string }[] }[]; strengths: string[] } }>) {
  for (const { evaluation: e } of Object.values(results)) {
    const rows = e.categories.flatMap(c => c.rows);
    for (const row of rows) row.note = row.note.replace('6–12°', '5–12°');
    if (rows.some(r => r.note.startsWith('slightly low — aim for 5–12°'))) e.strengths = e.strengths.filter(text => !text.startsWith('Good posture'));
  }
  return results;
}

/**
 * Metrics, score, texts and exported tables of the two test videos. After a change that is meant:
 * `KEEP=1 npx vitest run tests/integration/motion/reference.test.ts`, and look at what changed in test_data/motion/results.json.
 */
test('real runs give the results they gave', () => {
  const file = path.join(REFERENCE, 'results.json');
  const found = Object.fromEntries(skeletons.filter(c => /^test_scenario/.test(c.name)).flatMap(c => (['side', 'front'] as const).map(view => {
    const { width, height, heightCm } = c.options;
    const measured = { ...analyseGait(c.poses, { width, height, heightCm, view }), calibration: c.calibration };
    const { run, evaluation, charts, tables } = report(c.poses, width, height, heightCm, measured);
    return [`${c.name}, ${view}`, {
      run, evaluation, rows: charts.rows.filter((_, i) => i % 20 === 0), events: charts.events, contacts: contactsOf(run.landing_events),
      tables: { frames: tables.frames.split('\n').slice(0, 3), run: tables.run.split('\n') },
    }];
  })));
  const plain = JSON.parse(JSON.stringify(found));
  if (process.env.KEEP) writeFileSync(file, `${JSON.stringify(plain, null, 1)}\n`);
  assert.equal(Object.keys(plain).length, 4);
  same(withoutModel(plain), withoutModel(inWordsOfNow(JSON.parse(readFileSync(file, 'utf8')))), 'results', 1e-6);
});
