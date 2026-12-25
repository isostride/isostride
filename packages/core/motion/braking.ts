/**
 * How much the pelvis is slowed down after a landing: by how much its lowest speed is under the mean speed of the run, as a share
 * of that. Folland et al. (2017) measured it in 97 runners: those who lose less need less energy (r = 0.48).
 *
 * At an even pace the pelvis sways about a point that goes evenly with the runner: it falls behind while the foot brakes and
 * catches up later. That is 1 to 2 cm, little more than the landmarks shake, so one step does not tell. All of them are laid on
 * one another.
 */
import type { Side } from './gait';
import { mean, median } from './signal';

/** A foot on the ground: when it lands, passes under the hips and leaves, in ms. */
export interface Stand { side: Side; lands: number; under: number; leaves: number }

/** In percent of the speed of the run, and by how much it may be off by chance. */
export interface Braking { percent: number; error: number }

/** Fewer steps do not tell how much they differ. */
const MIN_STEPS = 6;
/** Runners differ by 3 to 11 %, so with a larger error a value says little. Of 45 films with enough steps 34 are under it. */
const MAX_ERROR = 2;
/** The halves and thirds of 20 films differ by 1.3 to 1.6 times more than leaving out steps tells. */
const FILMS_DIFFER = 1.4;

interface Row { group: number; x: number[]; y: number }

/**
 * Two waves in a step. One keeps only 0.7 of the loss of a made-up runner, two all of it, or 0.9 where the contact takes half
 * of a step, as in fast runners. A third made the error in films 1.3 to 2 times larger.
 */
const sway = (phase: number) => [1, 2].flatMap(n => [Math.cos(2 * Math.PI * n * phase), Math.sin(2 * Math.PI * n * phase)]);
/** How fast that changes with the phase. */
const speed = (phase: number) => [1, 2].flatMap(n => [-2 * Math.PI * n * Math.sin(2 * Math.PI * n * phase), 2 * Math.PI * n * Math.cos(2 * Math.PI * n * phase)]);
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

/**
 * @param hips how far the middle of the hips is ahead of a point that goes evenly with the runner, in each frame
 * @param toes the same of the toe of each foot
 */
export function brakingOf(times: number[], hips: (number | null)[], toes: Record<Side, (number | null)[]>, stands: Stand[]): Braking | null {
  // From one foot under the hips to the other. Where the speed of the film changes, or a landing was missed, a step takes another time.
  const pairs = stands.slice(1).flatMap((next, i) => next.side === stands[i].side ? [] : [{ ...stands[i], next: next.under }]);
  const usual = median(pairs.map(s => s.next - s.under)), steps = pairs.filter(s => Math.abs((s.next - s.under) / usual - 1) < 0.25);
  if (steps.length < MIN_STEPS) return null;
  const between = (from: number, to: number, value: (number | null)[], group: number, x: (t: number) => number[]) => {
    const rows: Row[] = [];
    times.forEach((t, i) => { if (t >= from && t < to && value[i] !== null) rows.push({ group, x: x(t), y: value[i]! }); });
    return rows;
  };
  // The ground goes back under the runner as fast as the toe that stands on it, until it is lifted at the end
  const [back] = fit(steps.flatMap((s, i) => between(s.lands, s.lands + 0.8 * (s.leaves - s.lands), toes[s.side], i, t => [t - s.lands])));
  const lands = median(steps.map(s => s.lands - s.under)), leaves = median(steps.map(s => s.leaves - s.under));
  const slowest = (rows: Row[]) => {
    const way = fit(rows);
    let least = 0, at = lands;
    for (let t = lands; t <= leaves; t++) { const now = dot(speed(t / usual), way); if (now < least) [least, at] = [now, t]; }
    return { percent: 100 * least / (back * usual), at: (at - lands) / (leaves - lands) };
  };
  // Each step about a level of its own: with one for all, every 2nd frame of the films gave a value 1.4 off instead of 1.1, and for fewer films
  const rows = steps.map(({ under, next }, i) => between(under, next, hips, i, t => sway((t - under) / (next - under))));
  const { percent, at } = slowest(rows.flat()), parts = Math.min(10, steps.length >> 1);
  const without = Array.from({ length: parts }, (_, k) => slowest(rows.filter((_, i) => Math.floor(i * parts / rows.length) !== k).flat()).percent);
  const middle = mean(without), error = FILMS_DIFFER * Math.sqrt((parts - 1) / parts * without.reduce((s, v) => s + (v - middle) ** 2, 0));
  // A foot brakes after it lands and pushes after the middle of the contact. In 33 films the speed was lowest at 0.18 to 0.46 of it; at another time that comes from the camera
  // Hips that go quite evenly, as nobody's do, are slowest anywhere: whether they were in time was then up to the rounding of the numbers
  return percent >= 0.05 && error <= MAX_ERROR && at > 0.1 && at < 0.6 ? { percent, error } : null;
}

/** What each column counts in the values, that fits them best. Each group is about a level of its own, and values far off do not count. */
function fit(rows: Row[]): number[] {
  const width = rows[0]?.x.length ?? 0, groups = new Map<number, number[]>();
  rows.forEach(({ group }, i) => { if (!groups.get(group)?.push(i)) groups.set(group, [i]); });
  let weights = rows.map(() => 1), found: number[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const x = rows.map(r => r.x), y = rows.map(r => r.y);
    for (const places of groups.values()) {
      const all = places.reduce((s, i) => s + weights[i], 0) || 1, level = (of: (i: number) => number) => places.reduce((s, i) => s + weights[i] * of(i), 0) / all;
      const xs = x[places[0]].map((_, k) => level(i => rows[i].x[k])), ys = level(i => rows[i].y);
      for (const i of places) { x[i] = rows[i].x.map((v, k) => v - xs[k]); y[i] = rows[i].y - ys; }
    }
    found = solve(Array.from({ length: width }, (_, a) => [...Array.from({ length: width }, (_, b) => x.reduce((s, r, i) => s + weights[i] * r[a] * r[b], 0)), x.reduce((s, r, i) => s + weights[i] * r[a] * y[i], 0)]));
    const off = x.map((r, i) => y[i] - dot(r, found)), far = 7 * median(off.map(Math.abs)) || 1;
    weights = off.map(v => Math.max(0, 1 - (v / far) ** 2) ** 2);
  }
  return found;
}

/** Linear equations, one in a row with its value last. */
function solve(rows: number[][]): number[] {
  const n = rows.length;
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) { const by = rows[k][i] / rows[i][i]; rows[k] = rows[k].map((v, j) => v - by * rows[i][j]); }
  return rows.map((r, i) => r[n] / r[i]);
}
