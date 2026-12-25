/** The metrics of a runner whose measures are known, and what must not change them. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type GaitOptions, type PoseFrame, type RunMetrics, analyseGait, contactsOf } from '@isostride/core/motion';
import { reference, same } from './reference';
import { PICTURE, runner, type Known } from './runner';

const analyse = (frames: PoseFrame[], options: Partial<GaitOptions> = {}) => analyseGait(frames, { ...PICTURE, heightCm: 178, ...options }).run;
const near = (actual: number | null, wanted: number, by: number, what = '') =>
  assert.ok(actual !== null && Math.abs(actual - wanted) <= by, `${what} ${actual}, wanted ${wanted} ± ${by}`);
const landings = (run: RunMetrics) => run.landing_events.filter(([, tag]) => tag === 'L' || tag === 'R').length;

for (const facing of [1, -1] as const) for (const [way, from, to] of [['slips back in', 0.7, 0.35], ['runs through', 0.3, 0.7], ['stays in the middle of', 0.5, 0.5]] as const) {
  test(`lean and foot have the right sign when a runner who goes ${facing > 0 ? 'right' : 'left'} ${way} the picture`, () => {
    const run = analyse(runner({ facing, from: facing > 0 ? from : 1 - from, to: facing > 0 ? to : 1 - to }));
    near(run.avg_trunk_lean, 7, 0.5, 'lean');
    near(run.avg_overstride_cm, 15, 2, 'foot ahead');
  });
}

const hide = (run: PoseFrame[], hidden: (joint: number) => boolean) => run.map(f => ({ ...f, score: f.score.map((v, k) => hidden(k) ? 0 : v) }));
const foot = (k: number) => k >= 17, legs = (k: number) => k >= 13;

test('the knees tell which way a runner goes when the feet are never seen, and in a single frame', () => {
  for (const facing of [1, -1] as const) {
    const run = runner({ facing, from: 0.5, to: 0.5 });
    near(analyse(hide(run, foot)).avg_trunk_lean, 7, 0.5, `feet hidden by a treadmill, ${facing}`);
    for (const at of [0, 7, 20]) near(analyse(run.slice(at, at + 1), { view: 'side' }).avg_trunk_lean, 7, 0.5, `frame ${at}, ${facing}`);
  }
});

test('the knees tell which way a runner goes when the feet are lifted up behind for most of the time', () => {
  const { width } = PICTURE;
  for (const facing of [1, -1] as const) {
    // Of the feet that lie flat in the picture two of three point back
    const run = runner({ facing, from: 0.5, to: 0.5 }).map((f, i) => i % 3 === 0 ? f
      : { ...f, x: f.x.map((x, k) => k === 17 || k === 20 ? f.x[k + 2] - facing * width * 0.04 : x) });
    near(analyse(run).avg_trunk_lean, 7, 0.5, `${facing}`);
  }
});

test('without the legs the way of the hips tells, and with neither no lean is given', () => {
  for (const facing of [1, -1] as const) {
    const passing = runner({ facing, seconds: 8 / 60, from: facing > 0 ? 0.3 : 0.7, to: facing > 0 ? 0.4 : 0.6 });
    near(analyse(hide(passing, legs), { view: 'side' }).avg_trunk_lean, 7, 0.5, `${facing}`);
    assert.equal(analyse(hide(runner({ facing, from: 0.5, to: 0.5 }), legs)).avg_trunk_lean, null);
  }
});

for (const spm of [160, 180, 200]) for (const bounce of [8, 12]) {
  test(`a bounce of ${bounce} cm at ${spm} steps per minute is measured at any frame rate`, () => {
    // The 10th to 90th percentile of a wave is 95% of it. At 24 a step has 7 or 8 frames, and none may be at its top
    for (const fps of [24, 30, 60, 120]) near(analyse(runner({ fps, spm, bounce })).vertical_oscillation_cm, bounce * 0.95, bounce * (fps < 30 ? 0.15 : 0.1), `${fps} fps`);
  });
}

test('the arms swing as far as they move, however they are held', () => {
  const swing = (arm: Known['arm']) => analyse(runner({ arm })).avg_arm_swing;
  near(swing(() => 30), 0, 0.5, 'held still');
  near(swing(phase => 30 * Math.sin(2 * Math.PI * phase)), 60, 2, 'from -30° to 30°');
  near(swing(phase => 30 * Math.sin(2 * Math.PI * phase) - 25), 60, 2, 'from -55° to 5°');
});

/** From the front: hips 60 pixels apart, of which one is lower while the foot on the other side is down. */
const fromTheFront = (drop: number, turned: number) => {
  const by = turned * Math.PI / 180, { width, height } = PICTURE;
  return runner({ seconds: 8, lean: 0 }).map(f => {
    const phase = f.timestampMs / 1000 / (120 / 175) % 1, tilt = Math.tan(drop * Math.PI / 180) * Math.sin(2 * Math.PI * phase);
    const flat = f.x.map((_, k) => [width / 2 + (k === 0 ? 0 : [5, 7, 9, 11, 13, 15, 17, 18, 19].includes(k) ? 56 : -56), f.y[k]]);
    flat[11][1] += 56 * tilt; flat[12][1] -= 56 * tilt;
    const x = flat.map(([a, b]) => width / 2 + (a - width / 2) * Math.cos(by) - (b - height / 2) * Math.sin(by));
    const y = flat.map(([a, b]) => height / 2 + (a - width / 2) * Math.sin(by) + (b - height / 2) * Math.cos(by));
    return { ...f, x, y };
  });
};
test('a tilted camera is no pelvis that drops', () => {
  const drop = (degrees: number, turned: number) => analyse(fromTheFront(degrees, turned), { view: 'front' }).avg_pelvic_drop;
  const upright = drop(6, 0)!;
  assert.ok(upright > 2.5, `${upright}`);
  for (const turned of [-10, 5, 10]) {
    near(drop(6, turned), upright, 0.6, `turned by ${turned}°`);
    near(drop(0, turned), 0, 0.5, `level, turned by ${turned}°`);
  }
});

for (const fps of [30, 60, 120]) for (const seconds of [3, 8]) {
  test(`all landings of a slow run are counted: ${seconds} s at ${fps} frames per second`, () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const run = analyse(runner({ fps, seconds, spm: 155, stance: 0.42, bounce: 7, dip: 1, shaken: 1.5, seed }));
      near(run.step_count, landings(run), 1, `seed ${seed}:`);
      near(run.cadence_spm, 155, 5);
    }
  });
}

test('when the clock of the video starts does not matter', () => {
  const moved = (frames: PoseFrame[], by: number) => frames.map(f => ({ ...f, timestampMs: f.timestampMs + by }));
  const runs = [
    ...[24, 30, 60].map(fps => ({ frames: runner({ fps, bounce: 8, shaken: 2 }), options: {} })),
    ...reference('skeletons').filter((c: { name: string }) => c.name.startsWith('test_')).map((c: { poses: PoseFrame[]; options: GaitOptions }) => ({ frames: c.poses, options: c.options })),
  ];
  for (const [i, { frames, options }] of runs.entries()) {
    const wanted = analyse(frames, options);
    for (const by of [1000, 8192, 12_345]) {
      same(analyse(moved(frames, by), options), wanted, `run ${i}, ${by} ms later`);
    }
  }
});

test('a few steps with the legs taken for each other give no impossible cadence', () => {
  const other = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 11, 14, 13, 16, 15, 20, 21, 22, 17, 18, 19];
  const swapped = (v: number[]) => other.map(k => v[k]);
  const { poses, options }: { poses: PoseFrame[]; options: GaitOptions } = reference('skeletons').find((c: { name: string }) => c.name.startsWith('test_scenario_1'));
  for (let at = 0; at + 6 <= poses.length; at++) for (const frames of [3, 6]) {
    const run = poses.map((f, i) => i < at || i >= at + frames ? f : { ...f, x: swapped(f.x), y: swapped(f.y), score: swapped(f.score) });
    const { cadence_spm } = analyse(run, options);
    assert.ok(cadence_spm === null || cadence_spm <= 250, `${frames} frames from ${at}: ${cadence_spm}`);
  }
});

test('from where the runner is seen does not depend on the shape of the picture', () => {
  // The shoulders as wide as this share of the trunk, 0.29 of 178 cm at 3.5 pixels
  const seen = (share: number, width: number) => analyse(runner({ seconds: 3 }).map(f => {
    const x = f.x.map(v => v - PICTURE.width / 2 + width / 2);
    x[5] += share * 0.29 * 178 * 3.5 / 2; x[6] -= share * 0.29 * 178 * 3.5 / 2;
    return { ...f, x };
  }), { width, height: PICTURE.height }).camera_view;
  for (const width of [PICTURE.width, 1080, 608]) {
    assert.deepEqual([0, 0.15, 0.35, 0.5].map(s => seen(s, width)), ['side', 'side', 'side', 'side'], `${width} wide`);
    assert.deepEqual([0.62, 0.7, 0.9].map(s => seen(s, width)), ['front', 'front', 'front'], `${width} wide`);
  }
});

test('the picture of the whole run has each landing once, with the foot on the ground', () => {
  const runs = [analyse(runner({ from: 0.1, to: 0.9 })), ...reference('skeletons').filter((c: { name: string }) => c.name.startsWith('test_'))
    .map((c: { poses: PoseFrame[]; options: GaitOptions }) => analyse(c.poses, c.options))];
  for (const run of runs as RunMetrics[]) {
    const shown = contactsOf(run.landing_events);
    assert.ok(shown.length > 0);
    assert.equal(shown.length, landings(run));
    for (const place of shown) assert.ok(run.landing_events.some(([from, tag], i) => !tag.startsWith('T') && from <= place
      && (run.landing_events.slice(i).find(([, t]) => t === `T${tag}`)?.[0] ?? from) >= place), `frame ${place}`);
  }
});

/** Points of the left and of the right side of the body, without the nose. */
const LEFT = [5, 7, 9, 11, 13, 15, 17, 18, 19];
/** The legs of two runners who take the same steps, as one: the left one of the first and the right one of the second. */
const legsOf = (left: PoseFrame[], right: PoseFrame[]) => left.map((f, i) => ({ ...f, x: f.x.map((x, k) => LEFT.includes(k) ? x : right[i].x[k]), y: f.y.map((y, k) => LEFT.includes(k) ? y : right[i].y[k]) }));

test('how far the foot lands ahead does not depend on the angle the runner is seen from, or on the leg', () => {
  // With the camera ahead of the runner the far hip and shoulder are ahead of the near ones in the picture, with it behind them the other way round. The feet land near the middle
  for (const facing of [1, -1] as const) for (const apart of [-12, 0, 8, 17]) for (const side of ['left', 'right'] as const) {
    const turned = runner({ facing, bounce: 8 }).map(f => ({ ...f, x: f.x.map((x, k) => {
      const wide = k === 5 || k === 6 ? 1.4 : k === 11 || k === 12 ? 1 : 0, far = LEFT.includes(k) === (facing > 0);
      return x + facing * (far ? 1 : -1) * wide * apart / 2 * 3.5;
    }) }));
    near(analyse(turned, { view: 'side', side }).avg_overstride_cm, 15, 1.5, `${side} foot, hips ${apart} cm apart, facing ${facing}`);
  }
});

test('the leg nearer to the camera is measured, unless its feet are out of the picture', () => {
  for (const facing of [1, -1] as const) {
    const film = legsOf(runner({ facing, ahead: 25, bounce: 8 }), runner({ facing, ahead: 10, bounce: 8 })), hidden = facing > 0 ? [16, 20, 21, 22] : [15, 17, 18, 19];
    near(analyse(film, { view: 'side' }).avg_overstride_cm, facing > 0 ? 10 : 25, 2, `facing ${facing}`);
    near(analyse(film.map(f => f.timestampMs > 1500 ? { ...f, score: f.score.map((s, k) => hidden.includes(k) ? 0 : s) } : f), { view: 'side' }).avg_overstride_cm, facing > 0 ? 25 : 10, 2, `facing ${facing}, near foot hidden`);
  }
});

test('a foot that the picture cuts off is not measured', () => {
  // The network puts it on the edge of the picture or a little beyond it, as sure as of others. In a film of a race that was in 159 of 179 frames
  const film = runner({ bounce: 8, dip: 2, seconds: 8 }), whole = analyse(film, { view: 'side' });
  const cut = (from: number, by: number) => film.map(f => f.timestampMs < from ? { ...f, y: f.y.map((y, k) => k < 15 ? y + by : Math.min(y + by, PICTURE.height * (k % 2 ? 1 : 1.01))) } : f);
  const all = analyse(cut(Infinity, 130), { view: 'side' }), half = analyse(cut(4000, 130), { view: 'side' });
  for (const k of ['avg_ground_contact_ms', 'avg_landing_knee_angle', 'avg_landing_ankle_angle', 'avg_overstride_cm', 'avg_knee_angle_at_contact'] as const) {
    assert.equal(all[k], null, k);
    near(half[k], whole[k]!, k === 'avg_ground_contact_ms' ? 8 : 1, `${k}, cut off in the first half`);
  }
});
