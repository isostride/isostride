/** What the skeleton in 3D has to be, whatever computes it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { JOINTS, type Point3, type PoseFrame, calibrate, leastSquares, reconstruct, segmentsOf } from '@isostride/core/motion';
import { poses, SIZE } from './run';

const { left: L, right: R } = JOINTS;
const run = (hidden: number[] = []): PoseFrame[] => poses({ seconds: 0.6 }).map(f => {
  // Arms, which the run made of numbers lacks
  for (const j of [L, R]) {
    f.x[j.elbow] = f.x[j.shoulder] - 30; f.y[j.elbow] = f.y[j.shoulder] + 120;
    f.x[j.wrist] = f.x[j.elbow] + 90; f.y[j.wrist] = f.y[j.elbow] - 20;
  }
  return { ...f, score: f.score.map((s, k) => hidden.includes(k) ? 0.1 : s) };
});
const distance = (a: Point3 | null, b: Point3 | null) => Math.hypot(a!.x - b!.x, a!.y - b!.y, a!.z - b!.z);

test('bones keep the lengths they were given in every frame', () => {
  const s = segmentsOf(178, { shank: 0.27, thigh: 0.26 });
  const { frames } = reconstruct(run(), s, SIZE.width, SIZE.height);
  assert.equal(frames.length, 18);
  for (const { landmarks: p } of frames) for (const [a, b, length] of [
    [L.hip, L.knee, 0.26 * 1.78], [R.knee, R.ankle, 0.27 * 1.78], [L.elbow, L.wrist, s.forearm],
    [L.hip, R.hip, s.hipWidth], [L.shoulder, R.shoulder, s.shoulderWidth],
  ]) assert.ok(Math.abs(distance(p![a], p![b]) - length) < 1e-9);
});

test('a given length of a segment counts before the measured one', () => {
  const s = segmentsOf(178, { shank: 0.27 }, { shank: 47 });
  assert.equal(s.shank, 0.47);
  const { frames } = reconstruct(run(), s, SIZE.width, SIZE.height);
  assert.ok(frames.every(f => Math.abs(distance(f.landmarks![L.knee], f.landmarks![L.ankle]) - 0.47) < 1e-9));
});

test('seen by the camera, the skeleton lies on the landmarks', () => {
  const poses = run();
  const { frames, focal } = reconstruct(poses, segmentsOf(178, calibrate(poses, SIZE.width).ratios), SIZE.width, SIZE.height);
  const misses = frames.flatMap((f, i) => [L, R].flatMap(j => [j.hip, j.knee, j.ankle, j.shoulder]).map(k => {
    const p = f.landmarks![k]!;
    return Math.hypot(p.x / p.z * focal + 500 - poses[i].x[k], p.y / p.z * focal + 500 - poses[i].y[k]);
  })).sort((a, b) => a - b);
  assert.ok(misses[misses.length >> 1] < 20, `half of them farther than ${misses[misses.length >> 1]} px, the runner being 740 px high`);
});

test('a hidden wrist gets a place, a frame with next to no landmarks does not', () => {
  const poses = run([L.wrist]);
  poses[5].score = poses[5].score.map((s, k) => [L.hip, R.hip, L.knee, R.knee].includes(k) ? s : 0.1);
  const { frames } = reconstruct(poses, segmentsOf(178), SIZE.width, SIZE.height);
  assert.deepEqual(frames.map(f => f.index), poses.map(p => p.index).filter(i => i !== 5));
  assert.ok(frames.every(f => Number.isFinite(f.landmarks![L.wrist]!.x)));
});

test('no runner, no skeleton', () => {
  const nobody = run().map(f => ({ ...f, score: f.score.map(() => 0.1) }));
  assert.deepEqual(reconstruct(nobody, segmentsOf(178), SIZE.width, SIZE.height).frames, []);
});

test('least squares stops at a bound, and leaves alone what nothing depends on', () => {
  const { x, converged } = leastSquares({
    residuals: ([a, b], out) => { out[0] = a - 3; out[1] = b + 1; }, count: 2,
    start: [0, 0, 0.5], lower: [-1, -Infinity, 0], upper: [2, Infinity, 1], maxEvaluations: 100,
  });
  assert.ok(converged);
  assert.ok(Math.abs(x[0] - 2) < 1e-6 && Math.abs(x[1] + 1) < 1e-6 && x[2] === 0.5, String(x));
});
