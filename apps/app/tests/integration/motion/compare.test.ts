/** Two analyses side by side: which two, and the second in step with the first. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { ChartsData, LandingTag, Row, Summary } from '@isostride/core/motion';
import { inStep, pairOf, sameLandings } from '@/app/motion/compare';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
/** Of so many frames at so many a second, with landings (and toe-offs) at places in them. */
const film = (frames: number, fps: number, events: [number, LandingTag][]): ChartsData => ({
  rows: Array.from({ length: frames }, (_, i) => ({ f: i, t: i / fps }) as Row), fps, aspect: 16 / 9, imgW: 1920, imgH: 1080,
  events: events.map(([f, s]) => ({ f, s })),
});

test('landings of the same foot are paired, from the first foot both have', () => {
  const a = film(100, 10, [[10, 'L'], [12, 'TL'], [20, 'R'], [30, 'L']]), b = film(100, 10, [[5, 'R'], [13, 'L'], [21, 'R'], [29, 'L']]);
  assert.deepEqual(sameLandings(a, b), [[1, 1.3], [2, 2.1], [3, 2.9]]);
  assert.deepEqual(sameLandings(b, a), [[0.5, 2], [1.3, 3]]);
});

test('a landing that one of them lacks does not put the feet out of step', () => {
  const a = film(100, 10, [[10, 'L'], [20, 'R'], [30, 'L'], [40, 'R'], [50, 'L']]);
  const lacks = film(100, 10, [[10, 'L'], [30, 'L'], [40, 'R'], [50, 'L']]);
  const whole = [[1, 1], [3, 3], [4, 4], [5, 5]];
  assert.deepEqual(sameLandings(a, lacks), whole);
  assert.deepEqual(sameLandings(lacks, a), whole);
});

test('at each landing of the first the second lands too, and between them its time runs evenly', () => {
  const steps = inStep(film(100, 10, [[10, 'L'], [20, 'R'], [30, 'L']]), film(200, 20, [[10, 'L'], [40, 'R'], [50, 'L']]));
  assert.equal(steps.start, 1);
  for (const [a, b] of [[1, 0.5], [2, 2], [3, 2.5], [1.5, 1.25], [2.5, 2.25]]) near(steps.at(a).time, b);
  near(steps.at(1.2).rate, 1.5);
  near(steps.at(2.2).rate, 0.5);
});

test('what is shown ends a step beyond the landings, and where either video ends', () => {
  const long = film(200, 10, [[50, 'L'], [60, 'R'], [70, 'L']]);
  const steps = inStep(long, long);
  near(steps.from, 4);
  near(steps.to, 8);
  // The second begins 0.2 s before its first landing and ends 0.3 s after its last
  const short = film(26, 10, [[2, 'L'], [12, 'R'], [22, 'L']]), cut = inStep(long, short);
  near(cut.from, 4.8);
  near(cut.to, 7.3);
  near(cut.at(cut.from).time, 0);
  near(cut.at(cut.to).time, 2.5);
});

test('without landings to pair both go at their own speed from where each starts', () => {
  const steps = inStep(film(50, 10, []), film(30, 10, [[10, 'L']]));
  assert.deepEqual(steps.landings, []);
  assert.equal(steps.at(steps.start).rate, 1);
  assert.ok(steps.from >= 0 && steps.to <= 4.9 && steps.at(steps.to).time <= 2.9 + 1e-9 && steps.at(steps.from).time >= -1e-9);
  assert.deepEqual(inStep(film(50, 10, [[10, 'R']]), film(30, 10, [[10, 'L']])).landings, []);
});

const summary = (id: string, over: Partial<Summary> = {}): Summary => ({
  id, name: id, createdAt: 0, recordedAt: null, seconds: 2, score: 80, grade: 'B', cadence: 170, contactMs: 240, bounceCm: 8, leanDegrees: 5, aheadCm: 10,
  slowMotion: false, view: 'side', heightCm: 178, hasVideo: false, video: null, bytes: 0, ...over,
});

test('the two are the last that compare, the earlier first', () => {
  const all = [summary('wrong', { cadence: 20 }), summary('new'), summary('front', { view: 'front' }), summary('slow', { slowMotion: true }), summary('old')];
  assert.deepEqual(pairOf(all, null, null), ['old', 'new']);
  assert.deepEqual(pairOf(all, 'old', null), ['old', 'new']);
  assert.deepEqual(pairOf(all, 'front', null), ['slow', 'front']);   // none compares: the nearest
  assert.deepEqual(pairOf(all, 'new', 'old'), ['new', 'old']);       // both named: as they were named
  assert.deepEqual(pairOf(all, 'new', 'new'), ['old', 'new']);
});

test('one that is gone stays named, and a single one has no other', () => {
  assert.deepEqual(pairOf([summary('one')], 'gone', null), ['gone', 'one']);
  assert.equal(pairOf([summary('one'), summary('two', { damaged: true })], null, null), null);
  assert.equal(pairOf([], 'gone', null), null);
});
