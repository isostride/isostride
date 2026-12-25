/** Where little is seen: a few steps, two runs past the camera, both legs on one for longer. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, analyseGait } from '@isostride/core/motion';
import { PICTURE, runner } from './runner';

const analyse = (frames: PoseFrame[]) => analyseGait(frames, { ...PICTURE, heightCm: 178, side: 'left' }).run;
const near = (actual: number | null, wanted: number | null, by: number, what: string) =>
  assert.ok(actual !== null && wanted !== null && Math.abs(actual - wanted) <= by, `${what}: ${actual}, wanted ${wanted} ± ${by}`);
const RUN = { bounce: 8, dip: 1 }, LEFT = [13, 15, 17, 18, 19], RIGHT = [14, 16, 20, 21, 22];
const legsUnseen = (f: PoseFrame): PoseFrame => ({ ...f, score: f.score.map((s, k) => k > 12 ? 0 : s) });
const exchanged = (f: PoseFrame): PoseFrame => {
  const swap = (v: number[]) => { const w = [...v]; LEFT.forEach((k, n) => { w[k] = v[RIGHT[n]]; w[RIGHT[n]] = v[k]; }); return w; };
  return { ...f, x: swap(f.x), y: swap(f.y) };
};
/** The left leg put on the right one. */
const ontoRight = (f: PoseFrame): PoseFrame => {
  const put = (v: number[]) => { const w = [...v]; LEFT.forEach((k, n) => { w[k] = v[RIGHT[n]]; }); return w; };
  return { ...f, x: put(f.x), y: put(f.y) };
};

test('the leg on the ground put on the one in the air for 50 ms, in every contact, does not cut the contacts short', () => {
  const fps = 60, spm = 175, film = runner({ ...RUN, fps, spm, shaken: 1 }), whole = analyse(film);
  for (const long of [2, 3]) {
    // The left foot is on the ground for the first 0.32 of its stride
    const spoilt = analyse(film.map(f => Math.abs(f.timestampMs / 1000 % (120 / spm) - 0.16 * 120 / spm) < long / 2 / fps ? ontoRight(f) : f));
    near(spoilt.avg_ground_contact_ms, whole.avg_ground_contact_ms, 8, `contact, ${long} frames`);
    near(spoilt.avg_overstride_cm, whole.avg_overstride_cm, 2, `foot ahead, ${long} frames`);
    near(spoilt.cadence_spm, whole.cadence_spm, 1.5, `cadence, ${long} frames`);
  }
});

test('of two runs past the camera at 186 and 166 steps per minute the cadence is the mean, wherever the first one is cut', () => {
  for (let cut = 0; cut < 12; cut++) {
    const first = runner({ ...RUN, fps: 30, seconds: 1.75, spm: 186, from: 0.1, to: 0.9 }).slice(0, 53 - cut);
    const second = runner({ ...RUN, fps: 30, seconds: 1.75, spm: 166, from: 0.9, to: 0.1, facing: -1 }).map(f => ({ ...f, index: f.index + 300, timestampMs: f.timestampMs + 10_000 }));
    near(analyse([...first, ...second]).cadence_spm, 176, 4, `the first one shorter by ${cut} frames`);
  }
});

test('one leg is not set against the other by a single contact of it', () => {
  // 1.1 s: two contacts of the one foot and one of the other
  const run = analyse(runner({ ...RUN, fps: 60, spm: 175, seconds: 1.1, shaken: 1 }));
  assert.deepEqual([run.symmetry_knee, run.symmetry_ankle, run.symmetry_hip], [null, null, null]);
  assert.notEqual(run.avg_knee_angle_at_contact, null);
  assert.notEqual(analyse(runner({ ...RUN, fps: 60, spm: 175, seconds: 3, shaken: 1 })).symmetry_knee, null);
});

test('from less than two steps neither the bounce nor the swing of the arms is told', () => {
  const swinging = { ...RUN, fps: 60, spm: 175, arm: (phase: number) => 25 * Math.cos(2 * Math.PI * phase) };
  const short = analyse(runner({ ...swinging, seconds: 0.4 })), long = analyse(runner({ ...swinging, seconds: 3 }));
  assert.deepEqual([short.vertical_oscillation_cm, short.avg_arm_swing], [null, null]);
  assert.ok(long.vertical_oscillation_cm! > 5 && long.avg_arm_swing! > 30, `${long.vertical_oscillation_cm} cm, ${long.avg_arm_swing}°`);
});

test('legs exchanged for a quarter of a second are put right at 240 frames per second as at 60', () => {
  for (const fps of [60, 120, 240]) for (const spm of [165, 190]) {
    const film = runner({ ...RUN, fps, spm, seconds: 3, shaken: 1 }), whole = analyse(film), what = `${fps} fps, ${spm} steps per minute`;
    const spoilt = analyse(film.map(f => [0.4, 1.3, 2.3].some(s => f.timestampMs / 1000 >= s && f.timestampMs / 1000 < s + 0.26) ? exchanged(f) : f));
    near(spoilt.cadence_spm, spm, 3, `${what}, cadence`);
    near(spoilt.avg_ground_contact_ms, whole.avg_ground_contact_ms, 10, `${what}, contact`);
    near(spoilt.avg_knee_angle_at_contact, whole.avg_knee_angle_at_contact, 2, `${what}, knee`);
  }
});

test('frames that are missing in a film of two seconds change the cadence by less than 3, wherever they are', () => {
  // At 25 and 30 frames per second two of them still change it by up to 10
  for (const [fps, most] of [[30, 1], [60, 2]]) for (let gone = 1; gone <= most; gone++) {
    const film = runner({ ...RUN, fps, seconds: 1.9, spm: 180 });
    for (let i = 2; i + gone < film.length - 2; i++) {
      const { cadence_spm } = analyse(film.filter((_, k) => k < i || k >= i + gone));
      if (cadence_spm !== null) near(cadence_spm, 180, 3, `${fps} fps, ${gone} missing from frame ${i}`);
    }
  }
});

test('a leg hidden for 75 ms in the middle of every contact is read without the noise of the frames beside', () => {
  const fps = 240, spm = 175, stride = 120 / spm, at = 0.12 * stride, whole = analyse(runner({ ...RUN, fps, spm, seconds: 1.8 }));
  for (let seed = 1; seed <= 12; seed++) {
    const film = runner({ ...RUN, fps, spm, seconds: 1.8, shaken: 2, seed });
    const run = analyse(film.map(f => Math.abs(f.timestampMs / 1000 % stride - at) < 9 / fps ? legsUnseen(f) : f));
    near(run.avg_knee_angle_at_contact, whole.avg_knee_angle_at_contact, 6, `film ${seed}, knee`);
    near(run.avg_ankle_angle_at_contact, whole.avg_ankle_angle_at_contact, 7, `film ${seed}, ankle`);
  }
});

test('a contact in which the foot is told on the ground in a single frame counts neither as a landing nor in mid-stance', () => {
  for (const fps of [25, 30]) for (const place of [0.1, 0.2]) {
    const spm = 175, stride = 120 / spm, film = runner({ ...RUN, fps, spm, seconds: 2.4, ahead: 25 }), whole = analyse(film), what = `${fps} fps, on the ground at ${place} of the stride only`;
    const run = analyse(film.map(f => {
      const at = f.timestampMs / 1000 / stride;
      if (Math.floor(at) !== 2 || at % 1 > 0.36 || Math.abs(at % 1 - place) * stride * fps < 0.5) return f;
      return { ...f, y: f.y.map((y, k) => [15, 17, 19].includes(k) ? y - 50 : y) };   // 15 cm too high
    }));
    near(run.avg_overstride_cm, whole.avg_overstride_cm, 1.5, `${what}, foot ahead`);
    near(run.avg_landing_knee_angle, whole.avg_landing_knee_angle, 1.5, `${what}, knee at landing`);
    near(run.avg_knee_angle_at_contact, whole.avg_knee_angle_at_contact, 1.5, `${what}, knee in mid-stance`);
  }
});
