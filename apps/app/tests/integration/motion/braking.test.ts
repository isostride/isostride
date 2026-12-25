/** How much the pelvis is slowed down after the landings, of a runner for whom that is known, and when nothing may be said of it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type GaitOptions, type PoseFrame, type Stand, analyseGait, brakingOf } from '@isostride/core/motion';
import { reference } from './reference';
import { PICTURE, runner, type Known } from './runner';

const near = (actual: number | null, wanted: number, by: number, what = '') =>
  assert.ok(actual !== null && Math.abs(actual - wanted) <= by, `${what} ${actual}, wanted ${wanted} ± ${by}`);
const film = (known: Known = {}) => runner({ loss: 0.1, fps: 30, bounce: 8, dip: 1, shaken: 1, ...known });
const analyse = (frames: PoseFrame[], options: Partial<GaitOptions> = {}) => analyseGait(frames, { ...PICTURE, heightCm: 178, ...options }).run;
const braking = (known: Known = {}) => analyse(film(known)).pelvis_braking;

for (const fps of [25, 30, 60, 120]) test(`a known loss is found at ${fps} frames per second, whichever way the runner goes`, () => {
  for (const facing of [1, -1] as const) for (const loss of [0.05, 0.1, 0.15]) near(braking({ fps, facing, loss }), 100 * loss, 1, `${facing}`);
});

test('of a runner who loses nothing it says about nothing, or keeps silent', () => {
  for (const fps of [25, 30, 60, 120]) for (const seed of [1, 2, 3, 4]) {
    const found = braking({ fps, seed, loss: 0 });
    assert.ok(found === null || found < 1.5, `${found} at ${fps}`);
  }
});

test('the camera may go along, as at a treadmill, or stand by the road', () => {
  for (const facing of [1, -1] as const) for (const [from, to] of [[0.5, 0.5], [0.1, 0.9], [0.6, 0.4]])
    near(braking({ facing, from: facing > 0 ? from : 1 - from, to: facing > 0 ? to : 1 - to }), 10, 1, `${facing} from ${from} to ${to}`);
});

test('a runner who comes back the other way is measured in both passes, also if the hips are seen a little beside where they are', () => {
  const [there, back] = ([1, -1] as const).map(facing => film({ facing, seconds: 3, from: facing > 0 ? 0.1 : 0.9, to: facing > 0 ? 0.9 : 0.1 }));
  const both = [...there, ...back.map(f => ({ ...f, index: f.index + 150, timestampMs: f.timestampMs + 5000 }))];
  const { pelvis_braking, pelvis_braking_error } = analyse(both.map(f => ({ ...f, x: f.x.map((x, k) => k === 11 || k === 12 ? x + 12 : x) })));
  near(pelvis_braking, 10, 1);
  assert.ok(pelvis_braking_error! < 1, `may be off by ${pelvis_braking_error}`);
});

test('the contact may be as short as in a race and as long as in a jog', () => {
  // Two waves keep a little less of it where the foot is in the air for half of the step
  for (const [ms, spm] of [[170, 190], [220, 175], [280, 165]]) near(braking({ spm, stance: ms / (120000 / spm), shaken: 0 }), 10, 1, `${ms} ms`);
});

test('in slow motion it is the same, also when only a part of the film is slow', () => {
  const taken = film({ fps: 240, seconds: 8 }), slow = (from: number, to: number) => taken.filter(({ timestampMs: ms }, i) => i % 8 === 0 || ms >= from && ms < to).map((f, index) => ({ ...f, index, timestampMs: index * 1000 / 30 }));
  near(analyse(slow(0, 8000)).pelvis_braking, 10, 1, 'all of it');
  near(analyse(slow(5000, 8000)).pelvis_braking, 10, 1.5, 'the end of it');
  near(analyse(slow(0, 4500)).pelvis_braking, 10, 1.5, 'more than half of the steps');
});

test('a few frames with the legs taken for each other, or with the hips elsewhere, change little', () => {
  const run = film(), as = analyse(run).pelvis_braking!, other = [0, 5, 6, 7, 8, 9, 10, 12, 11, 14, 13, 16, 15, 20, 21, 22, 17, 18, 19];
  const at = (k: number) => k < 5 ? k : other[k - 4];
  const swapped = run.map((f, i) => i % 45 === 20 ? { ...f, x: f.x.map((_, k) => f.x[at(k)]), y: f.y.map((_, k) => f.y[at(k)]) } : f);
  near(analyse(swapped).pelvis_braking, as, 0.7, 'legs');
  const elsewhere = run.map((f, i) => i % 30 === 11 ? { ...f, x: f.x.map((x, k) => k === 11 || k === 12 ? x + 50 : x) } : f);
  near(analyse(elsewhere).pelvis_braking, as, 0.7, 'hips');
});

test('of a real run it tells what the edges of the shorts in the picture do, also from every 2nd frame and in a mirror', () => {
  const run: PoseFrame[] = reference('landmarks')['test_scenario_2.MOV'], size = { width: 1080, height: 1920 };
  // The shorts, followed against the wall without the network, gave 9.6 to 9.7 % for the whole of this film
  for (const [what, frames] of Object.entries({ all: run, odd: run.filter((_, i) => i % 2), mirrored: run.map(f => ({ ...f, x: f.x.map(x => size.width - x) })) }))
    near(analyse(frames, size).pelvis_braking, 9.65, 1.5, what);
});

test('too little to tell gives nothing', () => {
  const run = film(), without = (...joints: number[]) => run.map(f => ({ ...f, score: f.score.map((s, k) => joints.includes(k) ? 0 : s) }));
  assert.ok(analyse(run).pelvis_braking !== null);
  for (const [what, frames, options] of [
    ['no frames', []], ['five steps', film({ seconds: 5 * 60 / 175 })], ['from the front', run, { view: 'front' }], ['from behind', run, { view: 'rear' }],
    ['ten frames per second', film({ fps: 10, shaken: 0 })], ['no toes', without(17, 20)], ['no hips', without(11, 12)],
    ['landmarks that shake by 3 cm', film({ shaken: 10 })],
  ] as [string, PoseFrame[], Partial<GaitOptions>?][]) {
    const { pelvis_braking, pelvis_braking_error } = analyse(frames, options);
    assert.deepEqual([pelvis_braking, pelvis_braking_error], [null, null], what);
  }
});

test('the error told is about that by which films of the same run differ', () => {
  for (const shaken of [1, 2]) {
    const runs = Array.from({ length: 24 }, (_, seed) => analyse(film({ seed, shaken, seconds: 4 }))).filter(r => r.pelvis_braking !== null);
    const values = runs.map(r => r.pelvis_braking!), middle = values.reduce((a, b) => a + b) / runs.length;
    const spread = Math.sqrt(values.reduce((s, v) => s + (v - middle) ** 2, 0) / (runs.length - 1)), told = runs.reduce((s, r) => s + r.pelvis_braking_error!, 0) / runs.length;
    assert.ok(runs.length > 16 && told > spread * 0.8 && told < spread * 2.2, `${runs.length} runs differ by ${spread}, told ${told}`);
  }
});

/** Steps of 350 ms with contacts of 220, the hips slowest by a tenth at a share of the contact. Some contacts may be found too late. */
function known(steps: number, share: number, late: number[] = []) {
  const step = 350, contact = 220;
  const stands = Array.from({ length: steps + 1 }, (_, i): Stand => { const at = i * step + (late.includes(i) ? 130 : 0); return { side: i % 2 ? 'right' : 'left', lands: at, under: at + 60, leaves: at + contact }; });
  const times = Array.from({ length: Math.ceil((steps + 1) * step / 20) }, (_, i) => i * 20);
  const toe = (side: string) => times.map(t => { const on = stands.find(s => s.side === side && t >= s.lands && t <= s.leaves); return on ? -(t - on.lands) / 1000 : null; });
  const hips = times.map(t => -0.1 * step / 1000 / (2 * Math.PI) * Math.sin(2 * Math.PI * (t - share * contact) / step));
  return brakingOf(times, hips, { left: toe('left'), right: toe('right') }, stands);
}

test('from six steps on it is told, and only if the hips are slowest while the foot brakes', () => {
  near(known(6, 0.4)?.percent ?? null, 10, 0.01);
  assert.equal(known(5, 0.4), null);
  for (const share of [0.2, 0.5]) near(known(12, share)?.percent ?? null, 10, 0.01, `at ${share}`);
  for (const share of [-0.2, 0, 0.75, 1]) assert.equal(known(12, share), null, `at ${share}`);
  near(known(20, 0.4, [3, 5, 8, 11, 13, 16])?.percent ?? null, 10, 0.01, 'with contacts found too late');
});

test('hips that go quite evenly give no value, whichever way the runner goes', () => {
  for (const facing of [1, -1] as const) for (const [from, to] of [[0.5, 0.5], [0.1, 0.9]]) {
    const { run } = analyseGait(runner({ facing, from, to, bounce: 8, seconds: 5 }), { ...PICTURE, heightCm: 178, view: 'side' });
    assert.deepEqual([run.pelvis_braking, run.pelvis_braking_error], [null, null], `facing ${facing}, from ${from} to ${to}`);
  }
});
