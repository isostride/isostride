/**
 * Which part of the foot lands first. test_data/motion/strikes.json: landings of real films as people read them, without knowing what the app said:
 * film, foot and picture, heel (h), whole foot (w) or forefoot (f), and how far the app saw the toes go down, in ten-thousandths of the height of
 * the picture. The first 119 were read alike by two people who did not know of each other, the others by one.
 * They guard the two thresholds only, which were set on them. That the turns are measured as before, reference.test.ts checks.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'vitest';
import { REFERENCE } from './reference';
import { type PoseFrame, analyseGait, strikeOf } from '@isostride/core/motion';
import { landing, PICTURE, type Known } from './runner';

const HEEL = 'Heel strike ⚠️', WHOLE = 'Midfoot', FOREFOOT = 'Forefoot / Midfoot 🌿';
const patternOf = (frames: PoseFrame[], view: 'side' | 'front' = 'side') => analyseGait(frames, { ...PICTURE, heightCm: 178, view }).run.foot_strike_pattern;
const KINDS = [[10, HEEL], [6.5, WHOLE], [2, FOREFOOT]] as const;

for (const fps of [24, 30, 60]) for (const [cm, pattern] of KINDS) test(`toes ${cm} cm up before the landing are told as ${pattern} at ${fps} frames per second`, () => {
  // Cadences that put the landings elsewhere between the frames, both ways, still and with the noise of the network
  for (const spm of [165, 176, 187]) for (const facing of [1, -1] as const) for (const shaken of [0, 2]) {
    const run: Known = { fps, spm, facing, shaken };
    assert.equal(patternOf(landing(run, () => cm)), pattern, JSON.stringify(run));
  }
});

test('neither the shape of the shoe nor how far the shin leans changes what is told', () => {
  for (const [cm, pattern] of KINDS) {
    const frames = landing({ shaken: 1 }, () => cm);
    const thickHeel = frames.map(f => ({ ...f, y: f.y.map((y, k) => k === 19 || k === 22 ? y - 3 * 3.5 : y) }));
    assert.equal(patternOf(thickHeel), pattern);
    for (const ahead of [5, 30]) assert.equal(patternOf(landing({ shaken: 1, ahead }, () => cm)), pattern, `foot ${ahead} cm ahead`);
  }
});

test('a heel on one side and a forefoot on the other are a mixed landing, with a whole foot the nearer leg counts', () => {
  assert.equal(patternOf(landing({}, side => side === 'left' ? 10 : 2)), 'Mixed');
  assert.equal(patternOf(landing({}, side => side === 'left' ? 2 : 10)), 'Mixed');
  // Who goes right shows the right side
  assert.equal(patternOf(landing({ facing: 1 }, side => side === 'left' ? 10 : 6.5)), WHOLE);
  assert.equal(patternOf(landing({ facing: -1 }, side => side === 'left' ? 10 : 6.5)), HEEL);
});

test('a slow runner whose toes come down late lands on the heel all the same', () => {
  // Contacts of 276 ms. At 100 ms they are told as the whole foot
  for (const fps of [30, 60]) for (const facing of [1, -1] as const) for (const down of [50, 60, 70, 80])
    assert.equal(patternOf(landing({ fps, spm: 165, stance: 0.38, facing, shaken: 1 }, () => 10, down)), HEEL, `${fps} fps, facing ${facing}, down after ${down} ms`);
});

test('from a single landing nothing is told, and the other leg helps out where one has few', () => {
  assert.equal(patternOf(landing({ fps: 60, seconds: 0.7 }, () => 10)), null);
  assert.equal(patternOf(landing({ fps: 60, seconds: 1.6 }, () => 10)), HEEL);
});

test('nothing is told from the front, nor with too few frames per second to see the foot turn', () => {
  assert.equal(patternOf(landing({}, () => 10), 'front'), null);
  assert.equal(patternOf(landing({ fps: 15 }, () => 10)), null);
});

test('landings of real films are told as people read them, as far as that goes', () => {
  const landings: [film: string, landing: string, eye: 'h' | 'w' | 'f', turn: number][] = JSON.parse(readFileSync(path.join(REFERENCE, 'strikes.json'), 'utf8'));
  const told = landings.map(([, , eye, turn]) => ({ eye, app: { [HEEL]: 'h', [WHOLE]: 'w', [FOREFOOT]: 'f' }[strikeOf(turn / 10000)] }));
  const share = (of: typeof told) => of.filter(l => l.app === l.eye).length / of.length;
  assert.ok(share(told) > 0.66, `${share(told)} of all`);
  for (const eye of ['h', 'w', 'f']) assert.ok(share(told.filter(l => l.eye === eye)) > 0.6, `${eye}: ${share(told.filter(l => l.eye === eye))}`);
  // A heel taken for a forefoot or the other way round
  assert.ok(told.filter(l => l.app + l.eye === 'hf' || l.app + l.eye === 'fh').length <= 5);
});
