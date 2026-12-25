/** The arithmetic and the results of real runs have to stay what they were when they were checked. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'vitest';
import { type Calibration, type GaitOptions, type PoseFrame, type WorldFrame, analyseGait, calibrate, contactsOf, findPeaks, fixed, leastSquares, percentile, prominenceOf, reconstruct, report, round, savgol, segmentsOf, std } from '@isostride/core/motion';
import { REFERENCE, reference, same } from './reference';

const { signals, roundings, problems }: {
  signals: {
    y: number[]; distance: number; prominence: number; height: number; window: number; peaks: number[];
    prominences: number[]; left: number[]; right: number[]; smooth: number[]; percentiles: number[]; std: number;
  }[];
  roundings: { value: number; texts: string[]; numbers: number[] }[];
  problems: { a: number[][]; b: number[][]; target: number[]; low: (number | null)[]; high: (number | null)[]; x: number[]; cost: number }[];
} = reference('numbers');
const skeletons: { name: string; options: GaitOptions; poses: PoseFrame[]; world: WorldFrame[]; calibration: Calibration; focal: number }[] = reference('skeletons');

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

test('least squares within bounds as in SciPy', () => {
  problems.forEach(({ a, b, target, low, high, x, cost }, i) => {
    const along = (row: number[], v: Float64Array) => row.reduce((s, r, k) => s + r * v[k], 0);
    const found = leastSquares({
      count: target.length, start: x.map(() => 0), maxEvaluations: 300,
      lower: low.map(v => v ?? -Infinity), upper: high.map(v => v ?? Infinity),
      residuals: (v, out) => target.forEach((t, r) => { out[r] = along(a[r], v) + 0.5 * Math.sin(along(b[r], v)) - t; }),
    });
    // It stops when the cost changes by less than 1e-8 of itself, which leaves x to its square root
    same([...found.x], x, `problem ${i}`, 1e-4);
    // and SciPy itself, with the last digits changed, repeats the cost to a millionth
    same(found.cost, cost, `cost ${i}`, 1e-6);
  });
});

/**
 * Metres. The solver stops when a step gains little, and where that is depends on the
 * last digits, which moves joints by up to 0.3 mm.
 */
const NEAR = 1e-3;
for (const c of skeletons) {
  test(`3D skeleton as checked: ${c.name}`, () => {
    const { width, height, heightCm } = c.options;
    const calibration = calibrate(c.poses, width);
    same(calibration, c.calibration, 'calibration');
    const { frames, focal } = reconstruct(c.poses, segmentsOf(heightCm!, calibration.ratios), width, height);
    assert.equal(focal, c.focal);
    assert.deepEqual(frames.map(f => f.index), c.world.map(f => f.index));
    const points = (f: WorldFrame) => [...f.landmarks!, f.midHip, f.leftFoot, f.rightFoot, f.leftAnkle, f.rightAnkle];
    frames.forEach((frame, i) => points(frame).forEach((p, k) => {
      const q = points(c.world[i])[k];
      assert.equal(p === null, q === null, `frame ${frame.index}, point ${k}`);
      if (p && q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < NEAR, `frame ${frame.index}, point ${k}`);
    }));
  });
}

/**
 * Metrics, score, texts and exported tables of the two test videos. After a change that is meant:
 * `KEEP=1 npx vitest run tests/integration/motion/reference.test.ts`, and look at what changed in test_data/motion/results.json.
 */
test('real runs give the results they gave', () => {
  const file = path.join(REFERENCE, 'results.json');
  const found = Object.fromEntries(skeletons.filter(c => /^test_scenario/.test(c.name)).flatMap(c => (['side', 'front'] as const).map(view => {
    const { width, height, heightCm } = c.options;
    const measured = { ...analyseGait(c.poses, { width, height, heightCm, view }, c.world), calibration: c.calibration, skeleton: { frames: c.world, focal: c.focal } };
    const { run, evaluation, charts, tables } = report(c.poses, width, height, heightCm, measured);
    return [`${c.name}, ${view}`, {
      run, evaluation, rows: charts.rows.filter((_, i) => i % 20 === 0), events: charts.events, contacts: contactsOf(run.landing_events),
      tables: { frames: tables.frames.split('\n').slice(0, 3), run: tables.run.split('\n') },
    }];
  })));
  const plain = JSON.parse(JSON.stringify(found));
  if (process.env.KEEP) writeFileSync(file, `${JSON.stringify(plain, null, 1)}\n`);
  assert.equal(Object.keys(plain).length, 4);
  same(plain, JSON.parse(readFileSync(file, 'utf8')), 'results', 1e-6);
});
