/** Films that play slower than the run went, for some of the time or all of it, and those that only look like it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, type RunMetrics, analyseGait } from '@isostride/core/motion';
import { CADENCE, poses, SIZE } from './run';
import { PICTURE, runner, type Known } from './runner';

const analyse = (frames: PoseFrame[], size = PICTURE) => analyseGait(frames, { ...size, heightCm: 178 }).run;
const near = (actual: number | null, wanted: number, by: number, what = '') =>
  assert.ok(actual !== null && Math.abs(actual - wanted) <= by, `${what} ${actual}, wanted ${wanted} ± ${by}`);

type Part = [from: number, to: number];
/** Pictures that the phone takes in a second, and for how long the film slows down and speeds up, in seconds of the run. */
const TAKEN = 240, RAMP = 0.3;

/**
 * What a phone makes of a run: the frames of the film come as often as ever, but in the slow parts, given in seconds of the run,
 * they show more of the pictures it took. `moments`: the second of the run that each frame shows.
 */
function film(run: PoseFrame[], times = 1, slow: Part[] = [], fps = 30) {
  const frames: PoseFrame[] = [], moments: number[] = [];
  for (let at = 0, index = 0; run[Math.round(at * TAKEN)]; index++) {
    frames.push({ ...run[Math.round(at * TAKEN)], index, timestampMs: index / fps * 1000 });
    moments.push(at);
    const away = Math.min(1, ...slow.map(([from, to]) => Math.max(0, from - at, at - to) / RAMP));
    at += times ** (away - 1) / fps;
  }
  return { frames, moments };
}

const OTHER = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 11, 14, 13, 16, 15, 20, 21, 22, 17, 18, 19];
/** With the left leg taken for the right one. */
const swapped = (f: PoseFrame) => ({ ...f, x: OTHER.map(k => f.x[k]), y: OTHER.map(k => f.y[k]) });

const SPM = 175, STEP = 60 / SPM, SECONDS = 10;
const taken = (known: Known = {}) => runner({ fps: TAKEN, seconds: SECONDS, spm: SPM, bounce: 8, dip: 1, shaken: 1, ...known });

/**
 * How near a film with slow parts comes to the same run at its own speed. In 72 of them the angles were off by 1° at most, the
 * bounce by 1 mm, the foot ahead by 6, the cadence by 0.6, and contact and flight by 3.4 ms.
 */
const LOOKS: [keyof RunMetrics, number][] = [
  ['avg_landing_knee_angle', 1.5], ['avg_landing_ankle_angle', 1.5], ['avg_tibia_angle', 1], ['avg_knee_angle_at_contact', 1], ['avg_ankle_angle_at_contact', 1.5],
  ['vertical_oscillation_cm', 0.2], ['avg_overstride_cm', 1], ['stride_length_cm', 1.5], ['avg_trunk_lean', 0.3],
];
const TIMES: [keyof RunMetrics, number][] = [['cadence_spm', 1], ['avg_ground_contact_ms', 6], ['avg_flight_time_ms', 6], ['duty_factor', 0.01]];
const alike = (run: RunMetrics, wanted: RunMetrics, metrics: [keyof RunMetrics, number][], what: string) => {
  for (const [metric, by] of metrics) near(run[metric] as number | null, wanted[metric] as number, by, `${what}, ${metric}:`);
};

for (const [where, slow] of Object.entries({
  'in the middle': [[2.5, 7]], 'at the beginning': [[0, 5]], 'at the end': [[5, SECONDS]], 'twice': [[2, 3.6], [6.4, 8]],
} satisfies Record<string, Part[]>)) for (const times of [2.5, 4, 8]) {
  test(`a run in slow motion ${where}, ${times} times slower, measures the same as at its own speed`, () => {
    const whole = taken({ seed: times }), { frames, moments } = film(whole, times, slow), run = analyse(frames), end = moments.at(-1)!;
    alike(run, analyse(film(whole).frames), [...TIMES, ...LOOKS], 'against its own speed');
    near(run.cadence_spm, SPM, 2);

    // All that is slow is named, and less than two steps more: the one beside a slow step may be a little slow too
    const named = run.slow_motion.map(part => part.map(s => moments[Math.round(s * 30)]));
    assert.equal(named.length, slow.length, JSON.stringify(run.slow_motion));
    slow.forEach(([from, to], i) => {
      const [first, last] = named[i], what = `${first} to ${last} for ${from} to ${to}`;
      assert.ok(first <= from && last >= Math.min(to, end), `${what} leaves some out`);
      assert.ok(first >= Math.max(0, from - RAMP - 2 * STEP) && last <= to + RAMP + 2 * STEP, `${what} is too long`);
    });
  });
}

test('a film that is slow all the way gives angles and lengths, but no times', () => {
  const whole = taken(), wanted = analyse(film(whole).frames);
  for (const times of [2.5, 4, 8]) {
    const { frames } = film(whole, times, [[0, SECONDS]]), run = analyse(frames);
    alike(run, wanted, LOOKS, `${times} times slower`);
    for (const [metric] of TIMES) assert.equal(run[metric], null, `${times} times slower, ${metric}`);
    assert.deepEqual(run.slow_motion, [[0, Math.round(frames.at(-1)!.timestampMs) / 1000]]);
  }
});

test('half the speed all the way is noticed at any cadence of a run', () => {
  for (const spm of [150, 165, 180, 190, 200, 205]) {
    const { frames } = film(taken({ spm, seconds: 5 }), 2, [[0, 5]]), run = analyse(frames);
    assert.deepEqual(run.slow_motion, [[0, Math.round(frames.at(-1)!.timestampMs) / 1000]], `${spm} spm`);
    assert.equal(run.cadence_spm, null, `${spm} spm`);
  }
});

test('slow motion is told by ten pictures in a second, and by those of a film that was made slower afterwards', () => {
  const whole = taken({ spm: 185 }), slow: Part[] = [[3, 7]];
  const told = ({ frames, moments }: ReturnType<typeof film>, shown: (i: number) => boolean, what: string) => {
    const kept = frames.filter((_, i) => shown(i)), { slow_motion } = analyse(kept);
    assert.equal(slow_motion.length, 1, `${what}: ${JSON.stringify(slow_motion)}`);
    const [from, to] = slow_motion[0].map(s => moments[Math.round(s * 30)]);
    assert.ok(from <= 3 && from > 3 - RAMP - 2.5 * STEP && to >= 7 && to < 7 + RAMP + 2.5 * STEP, `${what}: ${from} to ${to}`);
  };
  for (const times of [2.2, 2.5, 3, 4]) told(film(whole, times, slow), i => i % 3 === 0, `${times} times slower, every third frame`);
  // A picture of a film at 30 fps stays until the next one, which 8 times slower is for 267 ms
  for (const times of [2.5, 4, 8, 10]) {
    const made = film(whole, times, slow), picture = made.moments.map(at => Math.floor(at * 30 + 1e-6));
    told({ ...made, frames: made.frames.map((f, i) => ({ ...f, ...whole[picture[i] * TAKEN / 30], index: f.index, timestampMs: f.timestampMs })) }, i => picture[i] !== picture[i - 1], `made ${times} times slower`);
  }
});

for (const fps of [24, 30, 60, 120]) {
  test(`a film at the speed of the run is not in slow motion: ${fps} fps`, () => {
    for (const spm of [150, 160, 170, 180, 190, 200]) for (const facing of [1, -1] as const) for (const crosses of [true, false]) {
      const [from, to] = !crosses ? [0.5, 0.5] : facing > 0 ? [0.1, 0.9] : [0.9, 0.1], what = `${spm} spm, facing ${facing}, ${from} to ${to}:`;
      const frames = runner({ fps, seconds: 4, spm, facing, from, to, bounce: 8, shaken: 2, seed: spm }), run = analyse(frames);
      assert.deepEqual(run.slow_motion, [], what);
      near(run.cadence_spm, spm, 5, what);
      near(run.avg_ground_contact_ms, 0.32 * 120_000 / spm, 30, what);
      near(run.analysis_duration_s, (frames.length - 1) / fps, 1e-6, what);
    }
    for (const facing of [1, -1]) for (const crossesFrame of [true, false]) {
      const run = analyse(poses({ fps, facing, crossesFrame }), SIZE);
      assert.deepEqual(run.slow_motion, []);
      near(run.cadence_spm, CADENCE, 3);
    }
  });
}

const FPS = 30;
/** One after the other in the same film. */
const joined = (...parts: PoseFrame[][]) => parts.flat().map((f, index) => ({ ...f, index, timestampMs: index / FPS * 1000 }));
/** So many strides, that the next ones go on from where these end. */
const strides = (count: number, spm: number, known: Known = {}) => runner({ fps: FPS, seconds: count * 120 / spm, spm, bounce: 6, shaken: 2, ...known });
const unseen = (seconds: number) => runner({ fps: FPS, seconds }).map(f => ({ ...f, score: f.score.map(() => 0) }));
const WALK: Known = { stance: 0.62, lift: 14, ahead: 25, behind: -35, bounce: 3, lean: 2 };
const STAND: Known = { spm: 1e-6, stance: 0.62, lift: 0, ahead: 4, behind: -4, bounce: 0, lean: 0 };

test('who slows down to a walk is not in slow motion', () => {
  for (const seed of [1, 2, 3]) for (const walked of [2, 6, 12]) {
    const run = analyse(joined(strides(6, 175, { seed }), strides(1, 160, { lift: 38, stance: 0.38 }), strides(1, 140, { lift: 26, stance: 0.5 }), strides(walked, 105, { ...WALK, seed })));
    assert.deepEqual(run.slow_motion, [], `${walked} strides walked`);
  }
  for (const spm of [105, 75]) assert.deepEqual(analyse(strides(8, spm, WALK)).slow_motion, [], `walks all the way, ${spm} spm`);
  // One foot then stays up for longer than a step of the run, but not as high
  for (const spm of [60, 70]) assert.deepEqual(analyse(joined(strides(6, 175), strides(5, spm, { ...WALK, lift: 24 }))).slow_motion, [], `walks slowly, ${spm} spm`);
});

test('who stops and stands, or stands before the start, is not in slow motion', () => {
  const stands = runner({ fps: FPS, seconds: 3, shaken: 2, ...STAND });
  for (const run of [strides(7, 175), strides(6.5, 160), strides(3, 190)]) {
    assert.deepEqual(analyse(joined(run, stands)).slow_motion, [], 'stops');
    assert.deepEqual(analyse(joined(stands, run)).slow_motion, [], 'starts');
    assert.deepEqual(analyse(joined(run, stands, run)).slow_motion, [], 'goes on');
  }
});

test('who turns round outside the picture is not in slow motion', () => {
  for (const spm of [160, 175, 190]) for (const away of [0.8, 1, 1.3]) {
    const run = analyse(joined(strides(6, spm, { from: 0.4, to: 1 }), unseen(away), strides(6, spm, { from: 1, to: 0.4, facing: -1 })));
    assert.deepEqual(run.slow_motion, [], `${spm} spm, away for ${away} s`);
    near(run.cadence_spm, spm, 4);
  }
});

test('who runs behind somebody else for a moment is not in slow motion', () => {
  // In 1.25 to 2 steps the feet come level twice, unseen: three steps then look like one
  for (const spm of [170, 185, 200]) for (const hidden of [0.3, 0.4, 0.45, 0.5, 0.6]) for (let at = 2; at < 2.4; at += 1 / FPS) {
    const frames = runner({ fps: FPS, seconds: 5, spm, bounce: 6, shaken: 1 });
    const run = analyse(frames.filter(({ timestampMs: t }) => t < at * 1000 || t > (at + hidden) * 1000));
    assert.deepEqual(run.slow_motion, [], `${spm} spm, hidden for ${hidden} s from ${at.toFixed(2)}`);
    near(run.cadence_spm, spm, 10, `${spm} spm, hidden for ${hidden} s from ${at.toFixed(2)}:`);
  }
});

test('legs taken for each other for some steps are no slow motion', () => {
  for (const spm of [155, 175, 195]) {
    const run = runner({ fps: FPS, seconds: 6, spm, bounce: 6, shaken: 2 });
    for (const seconds of [0.1, 0.35, 0.7, 1.4]) for (let at = 2; at < 2.7; at += 2 / FPS)
      assert.deepEqual(analyse(run.map(f => f.timestampMs >= at * 1000 && f.timestampMs < (at + seconds) * 1000 ? swapped(f) : f)).slow_motion, [], `${spm} spm, ${seconds} s from ${at.toFixed(2)}`);
    // The feet then never seem to change, and with few frames not to come level either
    for (const every of [1, 2, 3])
      assert.deepEqual(analyse(run.filter((_, i) => i % every === 0).map(f => f.y[15] < f.y[16] ? swapped(f) : f)).slow_motion, [], `${spm} spm, always the same foot down, ${FPS / every} fps`);
  }
});

test('who comes out from behind somebody else with the legs taken for each other is not in slow motion', () => {
  for (const spm of [165, 180, 195]) for (const hidden of [0.15, 0.2, 0.25, 0.3]) for (let at = 2; at < 2.8; at += 1 / FPS) {
    const frames = runner({ fps: FPS, seconds: 5, spm, bounce: 6, shaken: 1 }).flatMap(f => {
      const since = f.timestampMs / 1000 - at;
      return since > 0 && since < hidden ? [] : [since > 0 && since < 1 ? swapped(f) : f];
    });
    assert.deepEqual(analyse(frames).slow_motion, [], `${spm} spm, hidden for ${hidden} s from ${at.toFixed(2)}`);
  }
});

test('a foot that is not seen while it is lifted makes no slow motion', () => {
  for (const spm of [160, 175, 190]) for (const share of [0.2, 0.4, 0.6]) for (const ankle of [15, 16]) for (const hidden of [0, 0.25, 0.35]) {
    const frames = runner({ fps: FPS, seconds: 5, spm, bounce: 6, shaken: 1 }).filter(({ timestampMs: t }) => t < 2000 || t > 2000 + hidden * 1000);
    const run = frames.map(f => f.y[31 - ankle] - f.y[ankle] < share * 180 ? f : { ...f, score: f.score.map((v, k) => k === ankle ? 0.2 : v) });
    assert.deepEqual(analyse(run).slow_motion, [], `${spm} spm, ankle ${ankle} hidden over ${share} of the trunk, and all of it for ${hidden} s`);
  }
});
