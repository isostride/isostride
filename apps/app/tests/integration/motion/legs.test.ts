/** Frames in which the network takes one leg for the other, or puts both on one, as it does while the legs pass each other. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, type RunMetrics, analyseGait } from '@isostride/core/motion';
import { PICTURE, runner } from './runner';

const analyse = (frames: PoseFrame[]) => analyseGait(frames, { ...PICTURE, heightCm: 178 });
const LEFT = [13, 15, 17, 18, 19], RIGHT = [14, 16, 20, 21, 22], SPM = 175;
/** Points of a frame taken from others of it. */
const taken = (f: PoseFrame, from: number[], to: number[]): PoseFrame => {
  const pick = (v: number[]) => { const w = [...v]; to.forEach((k, n) => { w[k] = v[from[n]]; }); return w; };
  return { ...f, x: pick(f.x), y: pick(f.y), z: pick(f.z), score: pick(f.score) };
};
const exchanged = (f: PoseFrame) => taken(f, [...LEFT, ...RIGHT], [...RIGHT, ...LEFT]);
/** Both on the leg that is on the ground. */
const bothOnOne = (f: PoseFrame) => f.y[15] > f.y[16] ? taken(f, LEFT, RIGHT) : taken(f, RIGHT, LEFT);
/** The frame nearest to the middle of each contact of the left leg, which is on the ground for the first 0.32 of its stride. */
const inMidStance = (f: PoseFrame, fps: number) => { const at = f.timestampMs / 1000 / (120 / SPM) % 1 - 0.16; return Math.abs(at) < 0.5 / fps / (120 / SPM); };

const KEYS = [
  ['cadence_spm', 1.5], ['avg_ground_contact_ms', 8], ['avg_flight_time_ms', 8], ['stride_length_cm', 3], ['avg_overstride_cm', 1.5], ['avg_landing_knee_angle', 1.5], ['avg_landing_ankle_angle', 1.5],
  ['avg_tibia_angle', 1.5], ['avg_knee_angle_at_contact', 1.5], ['avg_ankle_angle_at_contact', 1.5], ['symmetry_knee', 1.5], ['symmetry_ankle', 1.5], ['symmetry_hip', 1.5],
] as const;
function alike(run: RunMetrics, whole: RunMetrics, what: string) {
  for (const [k, by] of KEYS) assert.ok(run[k] !== null && Math.abs(run[k] - whole[k]!) <= by, `${what}: ${k} ${run[k]}, wanted ${whole[k]} ± ${by}`);
}

for (const fps of [25, 30, 60]) for (const facing of [1, -1] as const) test(`legs taken for each other in the middle of every contact change nothing, at ${fps} frames per second facing ${facing}`, () => {
  const film = runner({ fps, spm: SPM, facing, bounce: 8, dip: 1, shaken: 1 }), whole = analyse(film).run;
  for (const [what, wrong] of [['exchanged', exchanged], ['both on one leg', bothOnOne]] as const) {
    const spoilt = film.map(f => inMidStance(f, fps) ? wrong(f) : f);
    assert.ok(spoilt.filter((f, i) => f !== film[i]).length >= 8);
    alike(analyse(spoilt).run, whole, what);
  }
});

test('legs exchanged for some frames in a row, or in the first frames, change nothing', () => {
  const film = runner({ fps: 30, spm: SPM, bounce: 8, dip: 1, shaken: 1 }), whole = analyse(film).run;
  for (const [from, count] of [[60, 2], [61, 5], [64, 9], [0, 6], [174, 6]]) alike(analyse(film.map((f, i) => i >= from && i < from + count ? exchanged(f) : f)).run, whole, `${count} frames from ${from}`);
});

test('in slow motion they are put right as well', () => {
  const film = runner({ fps: 240, spm: SPM, seconds: 3, bounce: 8, dip: 1, shaken: 1 }).map(f => ({ ...f, timestampMs: f.index * 1000 / 30 })), whole = analyse(film).run;
  const { run } = analyse(film.map((f, i) => i % 97 < 6 ? exchanged(f) : i % 97 === 40 ? bothOnOne(f) : f));
  for (const [k, by] of KEYS) if (whole[k] !== null) assert.ok(Math.abs(run[k]! - whole[k]) <= by, `${k} ${run[k]}, wanted ${whole[k]} ± ${by}`);
});

for (const fps of [10, 12, 15, 24, 25, 60]) test(`no frame of a clean run is left out at ${fps} frames per second`, () => {
  for (const spm of [160, 195]) for (const lift of [30, 60]) {
    const { frames } = analyse(runner({ fps, spm, lift, ahead: 25, behind: -55, bounce: 8, shaken: 2 }));
    assert.deepEqual(frames.filter(f => f.knee_angle_left === null || f.left_foot_y === null).map(f => f.frame_index), []);
  }
});

test('from the front the legs keep the names the network gave them', () => {
  const film = runner({ fps: 30, spm: SPM }).map(f => ({ ...f, x: f.x.map((x, k) => x + (k === 5 ? 70 : k === 6 ? -70 : 0)) }));
  const { run, frames } = analyse(film.map((f, i) => i === 60 ? exchanged(f) : f));
  assert.notEqual(run.camera_view, 'side');
  assert.ok(frames.every(f => f.left_foot_y !== null));
});
