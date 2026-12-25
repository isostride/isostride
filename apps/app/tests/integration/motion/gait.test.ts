/** What the metrics have to mean, on runners made of numbers whose steps are known. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type GaitOptions, type PoseFrame, type WorldFrame, analyseGait, evaluate, onlyTheRunner, parabolaAt } from '@isostride/core/motion';
import { CADENCE, poses, SIZE, STANCE, STRIDE_S, world } from './run';

const analyse = (run: PoseFrame[], options: Partial<GaitOptions> = {}, placed?: WorldFrame[]) =>
  analyseGait(run, { heightCm: 178, view: 'side', ...SIZE, ...options }, placed).run;
const near = (actual: number | null, wanted: number, by: number) =>
  assert.ok(actual !== null && Math.abs(actual - wanted) <= by, `${actual}, wanted ${wanted} ± ${by}`);

for (const step of [1, 2, 3]) {
  test(`cadence holds with every ${step}. frame`, () => {
    near(analyse(poses({ step })).cadence_spm, CADENCE, CADENCE * 0.05);
  });
}

test('too few frames per second for the cadence are reported', () => {
  assert.equal(analyse(poses({ step: 3 })).cadence_unreliable, true);
});

for (const fps of [30, 29.97]) {
  test(`every 2nd frame of ${fps} per second is enough for the cadence`, () => {
    assert.equal(analyse(poses({ fps, step: 2 })).cadence_unreliable, false);
  });
}

for (const crossesFrame of [false, true]) {
  const where = crossesFrame ? 'across the frame' : 'in place';
  test(`direction of the run does not change overstride, ${where}`, () => {
    const right = analyse(poses({ facing: 1, crossesFrame })).avg_overstride_cm;
    assert.ok(right! > 0);
    near(analyse(poses({ facing: -1, crossesFrame })).avg_overstride_cm, right!, 0.2);
  });
  for (const facing of [1, -1]) {
    test(`3D overstride without height is measured at landing, ${where}, facing ${facing}`, () => {
      const run = poses({ facing, crossesFrame });
      assert.ok(analyse(run, { heightCm: null }, world(run, 0.07)).avg_overstride_cm! > 5);
    });
  }
}

test('3D does not replace the overstride seen in the image', () => {
  const run = poses();
  const flattened = world(run).map(w => {
    const ankle = { ...w.midHip!, x: w.midHip!.x - 0.4 };
    return { ...w, leftAnkle: ankle, rightAnkle: ankle };
  });
  assert.equal(analyse(run, {}, flattened).avg_overstride_cm, analyse(run).avg_overstride_cm);
});

test('no overstride from the front', () => {
  const run = poses();
  assert.equal(analyse(run, { view: 'front' }, world(run)).avg_overstride_cm, null);
});

test('a foot behind the hip gets the full score, one far ahead is penalised', () => {
  const nothing = analyseGait([], { heightCm: null, ...SIZE }).run;
  const score = (cm: number) => evaluate({ ...nothing, avg_overstride_cm: cm }, [])
    .categories.flatMap(c => c.rows).find(r => r.label === 'Foot ahead of the hips')!.score;
  assert.equal(score(-17.8), 100);
  assert.equal(score(17.8), 100);
  assert.ok(score(42) < score(38) && score(38) < score(32) && score(32) < 100);
});

for (const slowFrom of [1.5, 2, 3.5]) {
  test(`contact time and flight hold when the video slows down to 30 frames per second after ${slowFrom} s`, () => {
    const even = poses({ fps: 60 });
    const { avg_ground_contact_ms: contact, avg_flight_time_ms: flight, step_count } = analyse(even);
    const slowed = analyse(even.filter(f => f.timestampMs < slowFrom * 1000 || f.index % 2 === 0));
    near(slowed.avg_ground_contact_ms, contact!, 1000 / 24);   // even at 30 it differs by 41 ms
    near(slowed.avg_flight_time_ms, flight!, 1000 / 24);
    assert.equal(slowed.step_count, step_count);
  });
}

const RIGHT_FOOT = [20, 21, 22];
for (const from of [0, 3]) {
  test(`cadence holds when one foot is not seen from ${from} s on`, () => {
    const run = poses({ seconds: 6 }).map(f => f.timestampMs < from * 1000 ? f : { ...f, score: f.score.map((s, k) => RIGHT_FOOT.includes(k) ? 0.1 : s) });
    near(analyse(run).cadence_spm, CADENCE, CADENCE * 0.05);
  });
}

test('time without the runner is not time of the run, and the way back is not a foot behind the hips', () => {
  const there = poses({ seconds: 4, crossesFrame: true });
  const later = (run: PoseFrame[]) => run.map(f => ({ ...f, index: f.index + 420, timestampMs: f.timestampMs + 14_000 }));
  const once = analyse(there);
  const again = analyse([...there, ...later(there)]), back = analyse([...there, ...later(poses({ seconds: 4, crossesFrame: true, facing: -1 }))]);
  for (const run of [again, back]) {
    near(run.cadence_spm, CADENCE, CADENCE * 0.05);
    near(run.avg_overstride_cm, once.avg_overstride_cm!, 1.5);
    near(run.avg_ground_contact_ms, once.avg_ground_contact_ms!, 1000 / 24);
    near(run.stride_length_cm, once.stride_length_cm!, 3);
  }
});

test('cadence holds when the runner is not seen for 0.6 s, over the limit of 0.5 s, again and again', () => {
  const run = poses({ seconds: 8 }).filter(f => f.timestampMs % 2000 < 1400);
  near(analyse(run).cadence_spm, CADENCE, CADENCE * 0.08);
});

test('59.94 frames per second count as 60', () => {
  const warned = (effective_fps: number) => evaluate({ ...analyseGait([], { heightCm: null, ...SIZE }).run, effective_fps }, []).fps_warning;
  assert.deepEqual([warned(59.94), warned(50)], [false, true]);
});

test('a run whose feet are never seen has no steps, and is still analysed', () => {
  const run = poses().map(f => ({ ...f, score: f.score.map((s, k) => k >= 17 ? 0.1 : s) }));
  const metrics = analyse(run);
  assert.equal(metrics.step_count, 0);
  assert.equal(metrics.cadence_spm, null);
  assert.notEqual(metrics.avg_trunk_lean, null);
});

test('no runner in the video: no metrics', () => {
  const run = poses().map(f => ({ ...f, score: f.score.map(() => 0.1) }));
  const { frames, run: metrics } = analyseGait(run, { heightCm: 178, ...SIZE });
  assert.deepEqual(frames, []);
  assert.equal(metrics.cadence_spm, null);
});

for (const [past, left, view] of [[-0.01, 'right', 'side'], [0.01, 'right', 'front'], [0.01, 'left', 'rear']] as const) {
  test(`shoulders ${past < 0 ? 'under' : 'over'} 0.55 torsos apart, the left one on the ${left}, are a view from the ${view}`, () => {
    const apart = (0.55 + past) * (0.52 - 0.28) * SIZE.height * (left === 'right' ? 1 : -1);
    for (const face of [1, 0.1]) {   // out of the picture on a treadmill, say
      const metrics = analyse(poses().map(f => ({
        ...f,
        x: f.x.map((x, k) => k === 5 ? x + apart / 2 : k === 6 ? x - apart / 2 : x),
        score: f.score.map((s, k) => k === 0 ? face : s),
      })), { view: 'auto' });
      assert.equal(metrics.camera_view, view);
      assert.equal(metrics.avg_overstride_cm !== null, view === 'side' && face === 1);
      if (view !== 'side') assert.deepEqual([metrics.foot_strike_pattern, metrics.stride_length_cm], [null, null]);
    }
  });
}

/** The runner grows or shrinks in the picture, as seen by a camera that stands still. */
const nearing = (run: PoseFrame[], size: (u: number) => number) => run.map((f, i) => {
  const k = size(i / (run.length - 1));
  return { ...f, x: f.x.map(x => 500 + (x - 500) * k), y: f.y.map(y => 200 + (y - 200) * k) };
});
for (const [way, size] of Object.entries({
  'comes nearer': (u: number) => 1 / (8 - 7 * u),
  'goes away': (u: number) => 1 / (1 + 7 * u),
  'comes nearer and goes back': (u: number) => 1 / (1 + 7 * Math.abs(2 * u - 1)),
})) {
  test(`steps and bounce hold when the runner ${way}`, () => {
    const run = analyse(nearing(poses({ seconds: 12 }), size), { view: 'front' });
    near(run.cadence_spm, CADENCE, CADENCE * 0.02);
    near(run.vertical_oscillation_cm, 0, 1);   // the hips of this runner do not bounce
  });
}

test('a parabola through points on one gives its value, and a line that of a line', () => {
  const at = [-2, -1, 1, 3];
  near(parabolaAt(at, at.map(x => 5 + 2 * x - x * x)), 5, 1e-9);
  near(parabolaAt(at.slice(0, 2), [1, 3]), 5, 1e-9);
});

test('something else taken for the runner does not count, the runner far away does', () => {
  const run = poses({ seconds: 6, crossesFrame: true });
  const post = poses({ seconds: 1 }).map(f => ({
    ...f, index: f.index + 300, timestampMs: f.timestampMs + 10_000, x: f.x.map(x => 900 + x / 100), y: f.y.map(y => 100 + y / 10), score: f.score.map(() => 0.42),
  }));
  const clean = onlyTheRunner([...run, ...post]);
  assert.deepEqual(clean.slice(0, run.length), run);
  assert.ok(clean.slice(run.length).every(f => f.score.every(s => s === 0)));
  const far = post.map(f => ({ ...f, score: f.score.map(() => 0.8) }));
  assert.deepEqual(onlyTheRunner([...run, ...far]), [...run, ...far]);
  assert.deepEqual(onlyTheRunner([]), []);
});

/** The same runner in a picture of another shape: the pixels stay square. */
const inPicture = (run: PoseFrame[], width: number, height: number) =>
  run.map(f => ({ ...f, x: f.x.map(x => x + (width - SIZE.width) / 2), y: f.y.map(y => y + (height - SIZE.height) / 2) }));
test('the shape of the picture does not change what is measured', () => {
  const run = poses(), square = analyse(run);
  for (const [width, height] of [[1920, 1080], [1080, 1920]]) {
    const other = analyse(inPicture(run, width, height), { width, height });
    for (const angle of ['avg_trunk_lean', 'avg_tibia_angle', 'avg_landing_knee_angle', 'avg_knee_angle_at_contact', 'avg_landing_ankle_angle', 'avg_thigh_separation'] as const)
      near(other[angle], square[angle]!, 0.2);
    for (const cm of ['avg_overstride_cm', 'stride_length_cm'] as const) near(other[cm], square[cm]!, 0.5);
  }
  // Shoulders 10 pixels ahead of the hips and 240 above them
  near(square.avg_trunk_lean, Math.atan2(10, 240) * 180 / Math.PI, 0.1);
});

test('lean is forward in both directions, and backward is below 0', () => {
  for (const facing of [1, -1]) {
    near(analyse(poses({ facing })).avg_trunk_lean, 2.4, 0.1);
    const back = poses({ facing }).map(f => ({ ...f, x: f.x.map((x, k) => k === 5 || k === 6 ? x - facing * 40 : x) }));
    assert.ok(analyse(back).avg_trunk_lean! < -5);
  }
});

// Up to a frame of a phone video longer: the foot counts as down until it is a tenth of its lift up
test('contact time is the time on the ground', () => {
  for (const fps of [30, 60, 120]) near(analyse(poses({ fps, seconds: 8 })).avg_ground_contact_ms, STANCE * STRIDE_S * 1000, 1000 / 30);
});

test('a contact cut off by the end of the video is not measured', () => {
  const run = poses({ fps: 60, seconds: 6 }), whole = analyse(run);
  for (let first = 0; first < 40; first += 4) {
    const cut = analyse(run.slice(first, first + 150));
    near(cut.avg_ground_contact_ms, whole.avg_ground_contact_ms!, 12);
    near(cut.cadence_spm, CADENCE, CADENCE * 0.02);
  }
});

test('angles from the side come from the picture, with a height or without', () => {
  const run = poses(), depth = world(run).map((w, i) => ({
    ...w, landmarks: run[i].x.map((x, k) => ({ x: x / 500, y: run[i].y[k] / 500, z: 3 + (k % 3) * 0.3 })),
  }));
  const flat = analyse(run, { heightCm: null }), placed = analyse(run, {}, depth);
  for (const angle of ['avg_landing_knee_angle', 'avg_knee_angle_at_contact', 'avg_landing_ankle_angle', 'avg_thigh_separation', 'symmetry_step_length'] as const)
    assert.equal(placed[angle], flat[angle]);
});

test('even steps are even', () => near(analyse(poses({ seconds: 8 })).symmetry_step_length, 0, 2));

test('each view gives only what it shows', () => {
  const run = poses(), side = analyse(run), front = analyse(run, { view: 'front' }, world(run));
  assert.deepEqual([side.avg_trunk_rotation_range, side.avg_hip_rotation_range, side.avg_pelvic_drop], [null, null, null]);
  assert.deepEqual([front.avg_knee_angle_at_contact, front.avg_landing_ankle_angle, front.avg_ground_contact_ms, front.symmetry_knee, front.avg_arm_swing], [null, null, null, null, null]);
  assert.ok(front.cadence_spm !== null && front.avg_pelvic_drop !== null);
});

test('what was not measured is neither praised nor blamed', () => {
  const { run, frames } = analyseGait(poses(), { ...SIZE, heightCm: 178, view: 'front' });
  const { categories, strengths, improvements, running_style_en } = evaluate(run, frames);
  assert.deepEqual(categories.filter(c => c.weight > 0).map(c => c.name_en), ['Cadence', 'Vertical Efficiency', 'Upper Body', 'Pelvic & Stride']);
  assert.equal(strengths.length + improvements.length, 5);   // those four, and what this view does not show
  assert.equal(running_style_en, 'Unclassified');
});

test('toes pointed down at landing are not a landing on the heel', () => {
  const nothing = analyseGait([], { heightCm: null, ...SIZE }).run;
  const row = (ankle: number) => evaluate({ ...nothing, avg_landing_ankle_angle: ankle }, []).categories.flatMap(c => c.rows)[0];
  assert.match(row(92).note, /heel lands first/);
  assert.ok(row(92).score < 100 && row(120).score === 100 && row(145).score < 100);
  assert.doesNotMatch(row(120).note, /heel/);
});
