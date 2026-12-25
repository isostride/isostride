/** What is seen of a runner only in a part of a film, or badly. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, analyseGait } from '@isostride/core/motion';
import { PICTURE, runner } from './runner';

const analyse = (frames: PoseFrame[]) => analyseGait(frames, { ...PICTURE, heightCm: 178 });
const SHOULDERS = [5, 6], HIPS = [11, 12];
/** Points the network is less sure of, in the frames chosen. */
const unsure = (frames: PoseFrame[], points: number[], score: number, when: (f: PoseFrame) => boolean = () => true) =>
  frames.map(f => when(f) ? { ...f, score: f.score.map((s, k) => points.includes(k) ? score : s) } : f);

for (const [where, hidden] of [
  ['at the start', (f: PoseFrame) => f.timestampMs < 1000], ['at the end', (f: PoseFrame) => f.timestampMs >= 5000],
  ['at both ends', (f: PoseFrame) => f.timestampMs < 800 || f.timestampMs >= 5200],
] as const) test(`a runner whose shoulders are out of the picture ${where} stays as large as they are`, () => {
  const film = runner({ bounce: 8, dip: 1, from: 0.35, to: 0.65, shaken: 1 }), whole = analyse(film), part = analyse(unsure(film, SHOULDERS, 0, hidden));
  const change = part.zoom!.map((z, i) => z / whole.zoom![i]);
  assert.ok(Math.min(...change) > 0.9 && Math.max(...change) < 1.1, `made ${Math.min(...change).toFixed(2)} to ${Math.max(...change).toFixed(2)} times as large`);
  for (const [k, by] of [['avg_overstride_cm', 1.5], ['vertical_oscillation_cm', 1], ['stride_length_cm', 3], ['avg_landing_knee_angle', 1]] as const)
    assert.ok(Math.abs(part.run[k]! - whole.run[k]!) <= by, `${k} ${part.run[k]}, with the shoulders ${whole.run[k]}`);
});

test('hips and shoulders the network is unsure of give no number that is none', () => {
  for (const [points, score] of [[HIPS, 0.35], [[5], 0], [[6], 0], [SHOULDERS, 0]] as const) {
    const { run } = analyse(unsure(runner({ bounce: 8 }), [...points], score));
    for (const [key, value] of Object.entries(run)) assert.ok(typeof value !== 'number' || Number.isFinite(value), `${key} is ${value} with the points ${points} at ${score}`);
    assert.ok(Math.abs(run.cadence_spm! - 175) < 2, `cadence ${run.cadence_spm}`);
  }
});
