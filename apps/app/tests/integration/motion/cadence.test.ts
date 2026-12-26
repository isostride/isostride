/** Cadence, and the times that go with it, where contacts are told unevenly or are missing. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, analyseGait } from '@isostride/core/motion';
import { noise, PICTURE, runner } from './runner';

const analyse = (frames: PoseFrame[]) => analyseGait(frames, { ...PICTURE, heightCm: 178, view: 'side' }).run;
const near = (actual: number | null, wanted: number, by: number, what: string) =>
  assert.ok(actual !== null && Math.abs(actual - wanted) <= by, `${what}: ${actual}, wanted ${wanted} ± ${by}`);
const RUN = { bounce: 8, dip: 2 };
/** A frame in which the legs are not seen. */
const unseen = (f: PoseFrame): PoseFrame => ({ ...f, score: f.score.map((s, k) => k > 12 ? 0 : s) });

test('a runner whose left foot stays on the ground for longer than the right one keeps the cadence', () => {
  for (const fps of [25, 30, 60]) for (const spm of [165, 185]) {
    const stride = 120 / spm, long = runner({ ...RUN, spm, fps, seconds: 2.4, stance: 0.4 }), short = runner({ ...RUN, spm, fps, seconds: 2.4, stance: 0.26 });
    const film = long.map((f, i) => ({ ...f, x: f.x.map((x, k) => k > 12 && [14, 16, 20, 21, 22].includes(k) ? short[i].x[k] : x), y: f.y.map((y, k) => k > 12 && [14, 16, 20, 21, 22].includes(k) ? short[i].y[k] : y) }));
    near(analyse(film).cadence_spm, spm, 3, `${fps} fps, a stride of ${stride.toFixed(2)} s`);
  }
});

test('a frame without the legs in every stride does not halve the cadence, wherever it is', () => {
  // As on a treadmill at 24 km/h, where the network took one leg for the other in every stride: beside a landing or a toe-off that threw the contact out, and the cadence of this runner was 52 in place of 182
  for (const fps of [25, 30]) for (const spm of [172, 182, 195]) for (let after = -3; after < 9; after++) {
    const film = runner({ ...RUN, spm, fps, seconds: 4 }), landings = Array.from({ length: 12 }, (_, i) => Math.round(i * 120 / spm * fps));
    near(analyse(film.map(f => landings.includes(f.index - after) ? unseen(f) : f)).cadence_spm, spm, 1, `${fps} fps, ${spm} steps per minute, ${after} frames after a landing`);
  }
});

test('contacts that are missing do not change the cadence', () => {
  // Hidden twice in each second for up to 0.35 s, another time in each film: between two contacts that are found there are 1 to 4 steps
  for (let seed = 1; seed <= 12; seed++) {
    const by = noise(seed), spm = 160 + 5 * (seed % 9), fps = [24, 25, 30, 60][seed % 4], film = runner({ ...RUN, spm, fps, seconds: 7 });
    const gone = Array.from({ length: 6 }, (_, i) => [i * 1.1 + 0.4 + 0.1 * by(), 0.2 + 0.05 * Math.abs(by())]);
    const seen = film.filter(f => !gone.some(([from, long]) => f.timestampMs / 1000 >= from && f.timestampMs / 1000 < from + long));
    near(analyse(seen).cadence_spm, spm, 4, `film ${seed}, ${fps} fps`);
  }
});

test('hips and a foot hidden at once for half a second tell no landing at the end of it', () => {
  // The first frame that showed them again was taken for a landing of both feet: 218 in place of 200, 122 in a film of 2 s
  const hidden = (film: PoseFrame[], from: number, frames: number, joints: number[]) => film.map((f, i) => i >= from && i < from + frames ? { ...f, score: f.score.map((s, k) => joints.includes(k) ? 0 : s) } : f);
  for (const [fps, spm] of [[24, 200], [30, 170], [60, 175]]) for (const frames of [12, 18]) for (let from = 20; from < 80; from += 7) {
    const film = runner({ ...RUN, spm, fps, seconds: 5 }), told = analyse(hidden(hidden(film, from, frames, [11, 12]), from + 5, frames, [17, 18, 19])).cadence_spm;
    near(told, spm, 3, `${fps} fps, hidden from frame ${from} for ${frames}`);
  }
});

test('from one stride alone no cadence is told', () => {
  for (const fps of [25, 30, 60]) assert.equal(analyse(runner({ ...RUN, spm: 180, fps, seconds: 1 })).cadence_spm, null);
});

test('contact and flight add up to a step of the cadence that is shown', () => {
  for (const fps of [25, 30, 60]) for (const spm of [160, 180, 200]) for (const stance of [0.24, 0.34]) {
    const run = analyse(runner({ ...RUN, spm, fps, stance, seconds: 4 })), step = 60_000 / run.cadence_spm!;
    near(run.avg_ground_contact_ms! + run.avg_flight_time_ms!, step, 0.11, `${fps} fps, ${spm} steps per minute`);
    near(run.duty_factor, run.avg_ground_contact_ms! / step / 2, 0.001, `${fps} fps, ${spm} steps per minute, share of the time`);
  }
});
