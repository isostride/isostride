/** From when to when a foot is on the ground, on a runner whose contacts are known, and what must not change them. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type FrameMetrics, type GaitOptions, type PoseFrame, type Side, analyseGait, contactOf, fillGaps } from '@isostride/core/motion';
import { landing, noise, PICTURE, runner, type Known } from './runner';

const analyse = (frames: PoseFrame[], options: Partial<GaitOptions> = {}) => analyseGait(frames, { ...PICTURE, heightCm: 178, ...options });
const near = (actual: number | null, wanted: number, by: number, what = '') => between(actual, wanted - by, wanted + by, what);
const between = (actual: number | null, from: number, to: number, what = '') =>
  assert.ok(actual !== null && actual >= from && actual <= to, `${what} ${actual}, wanted ${from.toFixed(3)} to ${to.toFixed(3)}`);

/** What the runner does, in ms: a stride, and of it the contact and the flight. */
const known = ({ spm = 175, stance = 0.32 }: Known) => ({ stride: 120_000 / spm, contact: stance * 120_000 / spm, flight: (0.5 - stance) * 120_000 / spm });

/** Cadences and contacts of joggers and of the fastest, facing both ways, with and without 2 pixels of noise. */
const RUNS = [0, 2].flatMap(shaken => [160, 180, 200].flatMap((spm, i) => [0.22, 0.29, 0.36].map((stance, k): Known => ({ seconds: 4, spm, stance, shaken, facing: (i + k + shaken / 2) % 2 ? -1 : 1 }))));

// Longer than they are: a foot of this runner is still 4 cm high 13 ms before it lands, and 3 cm 10 ms after it left. Below 50 frames
// per second the way between two frames is taken for a straight line, which makes them shorter
for (const [fps, short, long] of [[24, 6, 26], [25, 6, 26], [30, 3, 28], [50, 0, 30], [60, 0, 30], [120, 0, 30]] as const) {
  test(`contacts are as long as those of the runner at ${fps} frames per second`, () => {
    for (const run of RUNS) between(analyse(runner({ ...run, fps })).run.avg_ground_contact_ms! - known(run).contact, -short, long, `${JSON.stringify(run)}: contact too long by`);
  });
  test(`flight and the share on the ground are those of the runner at ${fps} frames per second`, () => {
    for (const run of RUNS) {
      const { avg_flight_time_ms, duty_factor } = analyse(runner({ ...run, fps })).run, { stride, flight } = known(run);
      between(avg_flight_time_ms! - flight, -long, short, `${JSON.stringify(run)}: flight too long by`);
      between(duty_factor! - run.stance!, -(short + 2) / stride, (long + 2) / stride, `${JSON.stringify(run)}: share too large by`);
    }
  });
}

const { width, height } = PICTURE, tan = (degrees: number) => Math.tan(degrees * Math.PI / 180);
/** A road that slopes in the picture, by so many degrees at each second, under a runner who is upright. */
const onRoad = (run: PoseFrame[], slope: (seconds: number) => number) => run.map(f => ({ ...f, y: f.y.map((y, k) => y + tan(slope(f.timestampMs / 1000)) * (f.x[k] - f.x[11])) }));
/** By a camera that is not held level. */
const tilted = (run: PoseFrame[], degrees: number) => {
  const cos = Math.cos(degrees * Math.PI / 180), sin = Math.sin(degrees * Math.PI / 180);
  return run.map(f => ({
    ...f, x: f.x.map((x, k) => width / 2 + (x - width / 2) * cos - (f.y[k] - height / 2) * sin), y: f.x.map((x, k) => height / 2 + (x - width / 2) * sin + (f.y[k] - height / 2) * cos),
  }));
};
/** With how far the heel over the toes may be off, in cm: at the ends of a film the slope of a road that turns is that of half a second before. */
const WAYS: [string, number, (run: PoseFrame[]) => PoseFrame[]][] = [
  ['a road that slopes by -12°', 0.5, run => onRoad(run, () => -12)], ['a road that slopes by 12°', 0.5, run => onRoad(run, () => 12)],
  ['a camera tilted by -5°', 0.5, run => tilted(run, -5)], ['a camera tilted by 5°', 0.5, run => tilted(run, 5)],
  ['a road that turns from -8° to 8°', 1, run => onRoad(run, t => -8 + 4 * t)], ['a road that turns from 10° to -10°', 1, run => onRoad(run, t => 10 - 5 * t)],
];
for (const [what, cm, change] of WAYS) {
  test(`${what} changes neither contact nor flight nor how high the heel is over the toes`, () => {
    for (const fps of [25, 60]) for (const facing of [1, -1] as const) {
      const run = runner({ fps, seconds: 4, facing, shaken: 1 }), level = analyse(run), other = analyse(change(run)), which = `${fps} frames per second, facing ${facing}:`;
      near(other.run.avg_ground_contact_ms, level.run.avg_ground_contact_ms!, 8, `${which} contact`);
      near(other.run.avg_flight_time_ms, level.run.avg_flight_time_ms!, 8, `${which} flight`);
      assert.equal(other.run.foot_strike_pattern, level.run.foot_strike_pattern, which);
      for (const [i, f] of other.frames.entries()) near(f.heel_toe_diff_left! * 215, level.frames[i].heel_toe_diff_left! * 215, cm, `${which} heel under toe in frame ${i}, cm`);
    }
  });
  test(`${what} makes no heel strike of a landing on the toes, and the other way round`, () => {
    for (const facing of [1, -1] as const) for (const [part, higher, pattern] of [['heel', 10, 'Heel strike ⚠️'], ['toe', 2, 'Forefoot / Midfoot 🌿']] as const) {
      const run = landing({ seconds: 4, facing, shaken: 1 }, () => higher), level = analyse(run).run, other = analyse(change(run)).run;
      assert.deepEqual([level.foot_strike_pattern, other.foot_strike_pattern], [pattern, pattern], `${part} first, facing ${facing}`);
      near(other.avg_ground_contact_ms, level.avg_ground_contact_ms!, 16, `${part} first, facing ${facing}: contact`);
    }
  });
}

test('both legs have the same contacts', () => {
  for (const fps of [25, 30, 60]) for (const facing of [1, -1] as const) for (const slope of [0, 10]) {
    const run = onRoad(runner({ fps, facing, shaken: 1, seconds: 8 }), () => slope), [left, right] = (['left', 'right'] as const).map(side => analyse(run, { side }).run);
    near(right.avg_ground_contact_ms, left.avg_ground_contact_ms!, 8, `${fps} frames per second, facing ${facing}, ${slope}°: contact`);
  }
});

test('who runs on the spot has contacts too, told by the height', () => {
  for (const fps of [25, 60]) for (const shaken of [0, 2]) {
    const { run, frames } = analyse(runner({ fps, shaken, ahead: 5, behind: 5, seconds: 5 })), { contact } = known({}), what = `${fps} frames per second, noise ${shaken}: `;
    between(run.avg_ground_contact_ms! - contact, 0, 30, `${what}contact too long by`);
    for (const row of [run, ...frames]) for (const [name, v] of Object.entries(row)) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${name} is ${v}`);
  }
});

/** Of the feet in each frame, how far down they are and how far to the right of the hips, as `contactOf` takes them. */
const placesOf = (frames: FrameMetrics[], side: Side) => ({
  times: frames.map(f => f.timestamp_ms), down: fillGaps(frames.map(f => f[`${side}_foot_y`])),
  along: fillGaps(frames.map(f => f[`${side}_foot_x`] === null || f.hip_x === null ? null : (f[`${side}_foot_x`]! - f.hip_x) * width / height)),
});
const timeAt = (times: number[], place: number) => times[Math.floor(place)] + place % 1 * ((times[Math.ceil(place)]) - times[Math.floor(place)]);

test('a foot that hangs over the ground before it lands is not on it yet', () => {
  // As in films: 3 cm high for the last 80 ms, while it goes back at 0.4 of the speed of the ground
  for (const fps of [25, 30, 60]) for (const facing of [1, -1] as const) {
    const run: Known = { fps, facing, seconds: 5 }, { stride, contact } = known(run), speed = 60 / contact;
    const hanging = runner(run).map(f => {
      const x = [...f.x], y = [...f.y];
      for (const [offset, ...foot] of [[0, 15, 17, 19], [0.5, 16, 20, 22]]) {
        const left = stride * (1 - (f.timestampMs / stride + offset) % 1);
        if (left < 80) for (const [i, k] of foot.entries()) { x[k] = f.x[11] + facing * (15 + 0.4 * speed * left + [0, 15, -5][i]) * 3.5; y[k] = height * 0.9 - (3 + [8, 1, 1][i]) * 3.5; }
      }
      return { ...f, x, y };
    });
    between(analyse(hanging).run.avg_ground_contact_ms! - contact, -20, 30, `${fps} frames per second, facing ${facing}: contact too long by`);
  }
});

test('from the front the landings are told by the height alone, as before the ground was looked for', () => {
  for (const view of ['front', 'rear'] as const) {
    const { run } = analyse(runner({ fps: 30, seconds: 3, shaken: 1 }), { view });
    assert.equal(run.landing_events.map(([at, tag]) => `${at}${tag}`).join(' '), '10R 17TR 20L 28TL 31R 38TR 41L 48TL 51R 58TR 61L 69TL 72R 79TR');
    assert.equal(run.avg_ground_contact_ms, null);
  }
});

test('a contact does not go on behind a gap in the film', () => {
  // From the middle of a contact to the middle of the next one nothing is seen: on both sides the foot is on the ground
  for (const fps of [12, 30, 60]) {
    const { stride, contact } = known({}), { times, down, along } = placesOf(analyse(runner({ fps, seconds: 5 })).frames, 'left');
    const kept = times.flatMap((t, i) => t > 3 * stride + 0.6 * contact && t < 4 * stride + 0.4 * contact ? [] : [i]), of = (v: number[]) => kept.map(i => v[i]);
    const before = kept.findLastIndex(i => times[i] < 3.5 * stride);
    const first = contactOf(of(times), of(down), of(along), before), next = contactOf(of(times), of(down), of(along), before + 1);
    assert.ok(first.left < first.right || fps === 12, `${fps}`);
    assert.ok(first.right <= before && next.left >= before + 1, `${fps} frames per second: ${JSON.stringify([first, next])}, with the gap after ${before}`);
  }
});

test('a foot that is hidden from one contact to the next has not been on the ground all the time, and each is found as itself', () => {
  for (const fps of [25, 30, 60]) {
    const { stride, contact } = known({}), { times, down, along } = placesOf(analyse(runner({ fps, seconds: 5 })).frames, 'left');
    const hidden = (t: number) => t > 3 * stride + contact - 45 && t < 4 * stride + 45;
    // The first one a cm lower, by chance
    const low = fillGaps(down.map((v, i) => hidden(times[i]) ? null : times[i] < 3.5 * stride ? v + 0.005 : v)), way = fillGaps(along.map((v, i) => hidden(times[i]) ? null : v));
    const at = times.findIndex(t => t > 4 * stride + contact / 2), { left, right } = contactOf(times, low, way, at);
    // Hidden as it landed: that is known no nearer than to the first frame which shows it again
    between(timeAt(times, left), 4 * stride - 30, times.find(t => t >= 4 * stride + 45)! + 10, `${fps} frames per second: landing`);
    near(timeAt(times, right), 4 * stride + contact, 30, `${fps} frames per second: toe-off`);
  }
});

test('whatever is hidden or missing, a contact is one that can be, and near the true one where the foot was seen', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const next = noise(seed), share = () => (Math.abs(next()) * 997) % 1, to = (a: number, b: number) => a + (b - a) * share(), one = <T>(v: T[]) => v[Math.floor(share() * v.length)];
    const run: Known = { fps: one([24, 25, 30, 50, 60]), spm: to(150, 215), stance: to(0.22, 0.38), bounce: to(4, 10), facing: one([1, -1]), shaken: one([0, 1, 2]), seconds: 4, seed }, { stride, contact } = known(run);
    const slope = to(-12, 12), gone = [one([to(0.03, 0.4), 0]), to(0.05, 0.9)], from = [to(0.5, 3), to(0.5, 3)], hides = seed % 3, what = JSON.stringify(run);
    const missing = (t: number) => hides === 1 && t > from[1] * 1000 && t < (from[1] + gone[1]) * 1000, unseen = (t: number) => hides === 2 && t > from[0] * 1000 && t < (from[0] + gone[0]) * 1000;
    const poses = onRoad(runner(run), () => slope).filter(f => !missing(f.timestampMs)).map(f => unseen(f.timestampMs) ? { ...f, score: f.score.map((v, k) => k === 17 || k === 19 ? 0.1 : v) } : f);
    const { times, down, along } = placesOf(analyse(poses).frames, 'left');
    for (let n = 1; (n + 1) * stride < 4000; n++) {
      const inside = times.flatMap((t, i) => t >= n * stride && t <= n * stride + contact && !unseen(t) ? [i] : []);
      if (!inside.length) continue;
      const { left, right } = contactOf(times, down, along, inside.reduce((a, b) => down[b] > down[a] ? b : a)), on = timeAt(times, left), off = timeAt(times, right), which = `${what}, contact ${n}: ${on} to ${off}`;
      assert.ok(on <= off && off - on < Math.min(400, stride / 2), which);
      const seen = Array.from({ length: 40 }, (_, k) => n * stride - 100 + k * (contact + 200) / 39).every(t => !missing(t) && !unseen(t));
      if (seen) { near(on, n * stride, 25, `${which}: landing`); near(off, n * stride + contact, 25, `${which}: toe-off`); }
    }
  }
});
