/** A runner among other people: the detector finds everybody, and now and then it is surer of somebody else. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type Box, type People, type PoseFrame, follow as followIn, goesOver, onlyTheRunner } from '@isostride/core/motion';
import { PICTURE, runner } from './runner';

const follow = (frames: People[]) => followIn(frames, PICTURE.width);

/** As the detector gives it: around the body, with some room. */
const boxOf = ({ x, y }: PoseFrame): Box =>
  ({ x1: Math.min(...x.filter(v => v)) - 8, y1: Math.min(...y.filter(v => v)) - 20, x2: Math.max(...x) + 8, y2: Math.max(...y) + 8 });
/** Somebody further away. */
const smaller = (b: Box, by = 0.7): Box => ({ ...b, y2: b.y1 + (b.y2 - b.y1) * by, x2: b.x1 + (b.x2 - b.x1) * by });
const still = (frames: PoseFrame[]) => frames.map(f => ({ ...frames[0], index: f.index, timestampMs: f.timestampMs }));
/** Frame by frame, the first of the people being the one the detector is surest of. */
const film = (frames: PoseFrame[], boxes: (i: number) => (Box | null)[]): People[] =>
  frames.map(({ timestampMs }, i) => ({ timestampMs, boxes: boxes(i).filter(b => b !== null) }));
const lost = (chosen: (Box | null)[], own: Box[]) => chosen.flatMap((b, i) => b === own[i] ? [] : [i]);
const every = (n: number) => (i: number) => i % n === n - 1;

for (const [way, from, to] of [['stays in the picture', 0.4, 0.4], ['runs through it', 0.1, 0.9]] as const) for (const fps of [10, 30, 60]) {
  const frames = runner({ from, to, fps }), own = frames.map(boxOf), others = runner({ from: 0.6, to: 0.6, spm: 150, fps }).map(f => smaller(boxOf(f)));

  test(`a runner who ${way} is followed at ${fps} frames per second, whoever the detector is surer of now and then`, () => {
    for (const other of [every(7), every(3), (i: number) => i > fps && i <= fps * 1.3])
      assert.deepEqual(lost(follow(film(frames, i => other(i) ? [others[i], own[i]] : [own[i], others[i]])), own), []);
  });

  test(`a runner who ${way} is looked for where they have to be, at ${fps} frames per second, when they are not found`, () => {
    const hidden = (i: number) => i % fps >= fps * 0.5 && i % fps < fps * 0.7;
    const chosen = follow(film(frames, i => hidden(i) ? [others[i]] : [own[i], others[i]]));
    chosen.forEach((box, i) => {
      if (!hidden(i)) return assert.equal(box, own[i]);
      const middle = (b: Box) => (b.x1 + b.x2) / 2, tall = own[i].y2 - own[i].y1;
      assert.ok(box && Math.abs(middle(box) - middle(own[i])) < 0.15 * tall && Math.abs(box.y1 - own[i].y1) < 0.1 * tall, `frame ${i}`);
    });
  });
}

/** Two who run side by side, as far apart as a trunk is long. */
const pair = runner({ from: 0.45, to: 0.45 }), one = pair.map(boxOf), two = runner({ from: 0.55, to: 0.55, spm: 171 }).map(boxOf);

test('of two who run side by side one is followed all the time', () => {
  // Now one, now the other is the surer one, or one in the first half and the other in the second
  for (const surer of [(i: number) => i * 7 % 10 < 6, (i: number) => i < pair.length / 2])
    assert.deepEqual(lost(follow(film(pair, i => surer(i) ? [one[i], two[i]] : [two[i], one[i]])), one), []);
});

test('somebody seen for a moment does not take the place of the runner', () => {
  // A few frames of a box that rushes towards the runner, and would be right on them 0.4 s later
  const rushes = (i: number): Box | null => i >= 100 && i < 105 ? { ...one[128], x1: one[128].x1 - 30 * (128 - i), x2: one[128].x2 - 30 * (128 - i) } : null;
  const chosen = follow(film(pair, i => i < pair.length / 2 ? [one[i], two[i], rushes(i)] : [two[i], one[i]]));
  assert.deepEqual(lost(chosen, one), []);
});

test('when the runner is gone, whoever ran with them is followed on', () => {
  // The other one is hardly ever the surest while both are there
  const gone = (at: number) => follow(film(pair, i => i >= at ? [two[i]] : i % 9 ? [one[i], two[i]] : [two[i], one[i]]));
  gone(240).forEach((box, i) => assert.equal(box, i < 240 ? one[i] : two[i], `frame ${i}`));
  // Who is there for most of the video is better followed from the start
  assert.deepEqual(lost(gone(150), two), []);
});

test('a runner who is found again beside somebody in the background is followed on', () => {
  // Both stay in place, as on treadmills; for a second only the one in the background is found
  const frames = runner({ seconds: 9 }), own = frames.map(boxOf), behind = still(runner({ from: 0.7, to: 0.7, seconds: 9 })).map(f => smaller(boxOf(f), 0.6));
  const hidden = (i: number) => i >= 200 && i < 260;
  const chosen = follow(film(frames, i => hidden(i) ? [behind[i]] : [own[i], behind[i]]));
  chosen.forEach((box, i) => assert.equal(box, hidden(i) ? behind[i] : own[i], `frame ${i}`));
});

test('one person alone is followed as they are found', () => {
  const frames = runner({ from: 0.1, to: 0.9 }), own = frames.map(boxOf);
  assert.deepEqual(lost(follow(film(frames, i => [own[i]])), own), []);
  // Out of the picture for two seconds, and coming back from the other side
  const there = frames.map((_, i) => i < 120 ? own[i] : i < 240 ? null : { ...own[360 - i] });
  assert.deepEqual(follow(film(frames, i => [there[i]])), there);
  assert.deepEqual(follow([]), []);
  assert.deepEqual(follow(film(frames.slice(0, 3), () => [])), [null, null, null]);
});

test('a runner who passes somebody standing there is followed while passing', () => {
  const passing = runner({ seconds: 9, from: -0.7, to: 1.7 }), run = passing.map(boxOf), stands = still(runner({ seconds: 9 })).map(boxOf);
  const passes = (i: number) => i >= 180 && i < 360;
  const chosen = follow(film(passing, i => !passes(i) ? [stands[i]] : i % 3 ? [run[i], stands[i]] : [stands[i], run[i]]));
  // It takes a moment to see who the detector is surer of
  chosen.forEach((box, i) => { if (Math.abs(i - 270) < 60) assert.equal(box, run[i], `frame ${i}`); else if (!passes(i)) assert.equal(box, stands[i], `frame ${i}`); });
});

for (const fps of [25, 60]) test(`a camera that goes along with two runners does not go over to somebody by the road, at ${fps} frames per second`, () => {
  const frames = runner({ from: 0.45, to: 0.45, fps }), own = frames.map(boxOf), beside = runner({ from: 0.55, to: 0.55, spm: 171, fps }).map(boxOf);
  const stands = smaller(own[0], 0.62), goesBy = (i: number): Box => ({ ...stands, x1: stands.x1 + 600 * (i / fps - 3), x2: stands.x2 + 600 * (i / fps - 3) });
  const during = (i: number, seconds: number) => Math.abs(i / fps - 3) < seconds / 2;
  // They are in the picture for so long. For 0.7 s of it the detector is surest of them, otherwise now of one runner, now of the other
  for (const seconds of [3, 1.5]) {
    const chosen = follow(film(frames, i => [during(i, 0.7) ? goesBy(i) : null, ...i % 21 % 2 ? [beside[i], own[i]] : [own[i], beside[i]], during(i, seconds) && !during(i, 0.7) ? goesBy(i) : null]));
    assert.deepEqual(lost(chosen, own), [], `in the picture for ${seconds} s`);
  }
});

test('a runner who comes later is followed from then on, if they are there for more of the video than somebody before them', () => {
  // Both stay in place, so that it looks as if they went along with each other
  const behind = still(runner({ from: 0.7, to: 0.7 })).map(f => smaller(boxOf(f), 0.6));
  const chosen = follow(film(pair, i => i < 150 ? [behind[i]] : [one[i], behind[i]]));
  chosen.forEach((box, i) => assert.equal(box, i < 150 ? behind[i] : one[i], `frame ${i}`));
});

test('among many people everybody keeps their own box', () => {
  const crowd = Array.from({ length: 12 }, (_, k) => still(runner({ from: 0.05 + k * 0.08, to: 0.05 })).map(boxOf)), frames = runner({ from: 0.1, to: 0.9 }), own = frames.map(boxOf);
  const small = crowd.map(boxes => boxes.map(b => smaller(b, 0.55)));
  const chosen = follow(film(frames, i => every(5)(i) ? [small[i % 12][i], ...small.filter((_, k) => k !== i % 12).map(b => b[i]), own[i]] : [own[i], ...small.map(b => b[i])]));
  assert.deepEqual(lost(chosen, own), []);
});

test('it is told from when on the skeleton is on somebody else or in another shot', () => {
  const run = runner({ from: 0.3, to: 0.3 }), shot = runner({ from: 0.7, to: 0.7 });
  const mixed = (when: (i: number) => boolean) => run.map((f, i) => when(i) ? shot[i] : f);
  assert.equal(goesOver(mixed(i => i >= 180)), 3);
  // Somebody seen for less than a second changes little
  assert.equal(goesOver(mixed(i => i >= 320)), null);
  assert.equal(goesOver(mixed(i => i >= 180 && i < 200)), null);
  // Nor is it somebody else who leaves the picture and comes back
  const back = runner({ from: 0.9, to: 0.1, facing: -1 }).map(f => ({ ...f, index: f.index + 1000, timestampMs: f.timestampMs + 7000 }));
  for (const poses of [run, [...runner({ from: 0.1, to: 0.9 }), ...back], []]) assert.equal(goesOver(onlyTheRunner(poses)), null);
});

for (const fps of [25, 60]) test(`a runner who passes in front of somebody as tall is not taken for them, at ${fps} frames per second`, () => {
  // Who stands behind the runner is found only now and then, and the runner has the first choice of the boxes
  const frames = runner({ from: 0.1, to: 0.9, seconds: 2, fps }), own = frames.map(boxOf), tall = own[0].y2 - own[0].y1;
  for (let at = 0.2; at < 0.8; at += 0.02) for (const now of [2, 3]) {
    const stands: Box = { x1: 1920 * at - 0.13 * tall, x2: 1920 * at + 0.13 * tall, y1: own[0].y1 + 6, y2: own[0].y2 - 9 };
    const hidden = (i: number) => own[i].x1 < stands.x2 && own[i].x2 > stands.x1 && i % now > 0;
    assert.deepEqual(lost(follow(film(frames, i => [own[i], hidden(i) ? null : stands])), own), [], `at ${at.toFixed(2)}, found in every ${now}. frame`);
  }
});

test('of two who run together the one nearer to the middle of the picture is followed, unless the detector is much surer of the other', () => {
  const inside = runner({ from: 0.5, to: 0.5 }).map(boxOf);
  for (const from of [0.25, 0.75]) {
    const beside = runner({ from, to: from, spm: 171 }).map(boxOf);
    const chosen = (often: number) => follow(film(pair, i => i * 7 % 10 < often ? [beside[i], inside[i]] : [inside[i], beside[i]]));
    // Surest of the one beside in 6 and in 7 of 10 frames, then in 9
    for (const often of [6, 7]) assert.deepEqual(lost(chosen(often), inside), [], `from ${from}, ${often} of 10`);
    assert.deepEqual(lost(chosen(9), beside), [], `from ${from}`);
  }
});
