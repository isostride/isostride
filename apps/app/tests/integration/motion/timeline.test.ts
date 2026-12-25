/** What the player and the charts work out, on rows made by hand. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type ChartsData, JOINT_NAMES, type Joint, type JointName, type Row } from '@isostride/core/motion';
import { contacts, createPlayhead, distanceBetween, followRunner, landingFrom, rowAt, startOf, ticks } from '@/app/motion/timeline';
import { noSteps } from '@/app/motion/words';

const FPS = 30;
/** A runner 0.3 of the picture tall, on the way from right to left. */
const runner = (i: number, x: number): Row => {
  const row = { f: i, t: Number((i / FPS).toFixed(6)) } as Row;
  JOINT_NAMES.forEach((name, k) => { row[name] = [x + (k % 2) * 0.02, 0.4 + 0.3 * k / (JOINT_NAMES.length - 1), 0.9]; });
  return row;
};
const rows = Array.from({ length: 60 }, (_, i) => runner(i, 0.9 - i * 0.014));
const data = (over: Partial<ChartsData> = {}): ChartsData => ({ rows, fps: FPS, aspect: 16 / 9, imgW: 1920, imgH: 1080, ...over });

test('the row of a time is the frame shown then', () => {
  assert.equal(rowAt(rows, -0.1), -1);
  assert.equal(rowAt(rows, 0), 0);
  assert.equal(rowAt(rows, 0.0332), 1);     // the video rounds its times
  assert.equal(rowAt(rows, 0.0601), 1);
  assert.equal(rowAt(rows, 99), 59);
  for (const [i, row] of rows.entries()) assert.equal(rowAt(rows, row.t + 0.002), i);   // where a jump goes
  // 240 frames a second: 5 ms are more than a frame
  const fast = Array.from({ length: 480 }, (_, i) => ({ ...rows[0], f: i, t: Number((i / 240).toFixed(6)) }));
  for (const [i, row] of fast.entries()) for (const off of [-0.0005, 0, 0.0015]) assert.equal(rowAt(fast, row.t + off), i);
});

test('landings are found in both directions, toe-offs are not landings', () => {
  const d = data({ events: [{ f: 10, s: 'L' }, { f: 14, s: 'TL' }, { f: 20, s: 'R' }, { f: 25, s: 'TR' }, { f: 30, s: 'L' }] });
  assert.equal(landingFrom(d, 10, 1), 20);
  assert.equal(landingFrom(d, 30, 1), null);
  assert.equal(landingFrom(d, 20, -1), 10);
  assert.equal(startOf(d), 10);
  assert.equal(startOf(data()), 0);
  assert.deepEqual(contacts(d).map(c => [c.side, c.from, c.to]), [['left', 10, 14], ['right', 20, 25], ['left', 30, 30]]);
});

test('the picture follows the runner and never cuts off a joint', () => {
  const lost = rows.map((r, i) => i > 20 && i < 24 ? { f: r.f, t: r.t } as Row : r);
  for (const list of [rows, lost]) for (const [i, crop] of followRunner(list, FPS).entries()) {
    assert.ok(crop.size < 0.6 && crop.x >= 0 && crop.y >= 0 && crop.x + crop.size <= 1 + 1e-9 && crop.y + crop.size <= 1 + 1e-9);
    for (const name of JOINT_NAMES) {
      const joint = list[i][name];
      if (joint) assert.ok(joint[0] >= crop.x && joint[0] <= crop.x + crop.size && joint[1] >= crop.y && joint[1] <= crop.y + crop.size, `${name} in row ${i}`);
    }
  }
  assert.deepEqual(followRunner([{ f: 0, t: 0 } as Row], FPS), [{ x: 0, y: 0, size: 1 }]);
});

test('distances are measured in 3D, on the picture, or not at all', () => {
  const at = (row: Row, joints: Partial<Record<JointName, [number, number, number]>>) =>
    ({ ...row, ...Object.fromEntries(Object.entries(joints).map(([k, p]) => [k, [0.5, 0.5, 0.9, ...p] as Joint])) }) as Row;
  const placed = [
    at(rows[0], { lhp: [0, 0, 4], rhp: [0, 0, 4], ran: [0.3, 0.9, 4], rkn: [0.3, 0.5, 4] }),
    at(rows[1], { lhp: [3, 0, 8], rhp: [3, 0, 8], ran: [3.3, 0.9, 8] }),
  ];
  const same = distanceBetween(data({ rows: placed }), { row: 0, joint: 'ran' }, { row: 0, joint: 'rkn' })!;
  assert.ok(Math.abs(same.cm - 40) < 1e-6 && same.in3d && !same.alongRun);
  // 3 m aside and 4 m away is 5 m along the way of the hips
  const stride = distanceBetween(data({ rows: placed }), { row: 0, joint: 'ran' }, { row: 1, joint: 'ran' })!;
  assert.ok(stride.alongRun && Math.abs(stride.parts[0] - 500) < 1e-6 && stride.parts[2]! < 1e-6);
  const flat = distanceBetween(data({ scaleX: 400, scaleY: 225 }), { row: 0, joint: 'lhp' }, { row: 10, joint: 'lhp' })!;
  assert.ok(Math.abs(flat.cm - 56) < 1e-6 && !flat.in3d);
  // A runner far away is made larger before the scale is taken
  const far = distanceBetween(data({ scaleX: 400, scaleY: 225, rows: rows.map(r => ({ ...r, z: 2 })) }), { row: 0, joint: 'lhp' }, { row: 10, joint: 'lhp' })!;
  assert.ok(Math.abs(far.cm - 112) < 1e-6);
  assert.equal(distanceBetween(data(), { row: 0, joint: 'lhp' }, { row: 10, joint: 'lhp' }), null);
});

test('the playhead tells only of changes', () => {
  const head = createPlayhead(3);
  let told = 0;
  const stop = head.subscribe(() => told++);
  head.set(3); head.set(4); head.set(4); stop(); head.set(5);
  assert.deepEqual([told, head.row], [1, 5]);
});

test('ticks are round and within the axis', () => {
  assert.deepEqual(ticks(141, 172, 3), [150, 160, 170]);
  assert.deepEqual(ticks(0, 0.4, 4), [0, 0.1, 0.2, 0.3, 0.4]);
  assert.deepEqual(ticks(5, 5, 3), [5]);
});

test('only a run without a cadence has no steps to score', () => {
  assert.deepEqual([noSteps({ cadence_spm: null }), noSteps({ cadence_spm: 175 })], [true, false]);
});

test('a jump goes through the player while there is one', () => {
  const head = createPlayhead(3), jumps: number[] = [];
  head.go(5);
  assert.equal(head.row, 5);
  head.go = row => { jumps.push(row); head.set(row); };
  head.go(9);
  assert.deepEqual([head.row, jumps], [9, [9]]);
});
