/**
 * Where a film plays slower than the run went. A phone that films in slow motion leaves the beginning and the end of the film
 * at the speed of the run, and nothing in the file tells which is which. The steps do: in a run their time hardly changes.
 */
import { findPeaks, median, percentile } from './signal';

/** The time of a step where the film shows none at the speed of the run: 176 steps per minute. In ms, as all times here. */
const USUAL_STEP = 340;
/** The shortest it is likely to be: 200 steps per minute. By the usual one, half the speed was not noticed from 187 on. */
const FAST_STEP = 300;
/** Two steps in a row of somebody who runs. */
const STRIDE = [480, 1000] as const;
/** So many times longer than the others, a step is in slow motion. Between it and the usual speed the film slows down or speeds up. */
const SLOW = 1.9, SLOWER = 1.25;
/**
 * How high a foot is lifted over the other, in lengths of the trunk: 0.7 to 1.3 in a run, and 0.3 in a walk. In slow motion it is as
 * high as in the other steps; who slows down, turns round or stands lifts the feet less.
 */
const RUN_LIFT = 0.5, AS_HIGH = 0.75;
/** The feet count as being at different heights from this share of that on, which they are for three quarters of a step. */
const APART = 0.35;
/**
 * For so many steps of the run a foot stays over the other in slow motion, and is seen all the time. In 40 real films from the side
 * it was 1.01 at most at the speed of the run, and 1.33 at least in the steps that were found to be slow.
 */
const STAYS = 1.2;
/**
 * After a longer time without the feet nobody knows whether they changed in it: behind somebody else for 0.4 s, three steps looked
 * like one. In ms, and so many times longer than usual between the frames around: a film that was made slower afterwards shows
 * every picture for that long.
 */
const PAUSE = 100.3, LONGER = 2.5;

export interface Tempo {
  /** The time of each frame for the runner. */
  clock: number[];
  /** Of each frame, whether the film is slowed down there, or slows down or speeds up. */
  slow: boolean[];
}

/** From one time at which the feet are as high as each other to the next; the first and the last may be cut off. */
interface Step {
  from: number; to: number; whole: boolean;
  /** How high the foot is lifted over the other. */
  high: number;
  /** The longest time in which it was seen to stay over the other. */
  stays: number;
  humps: number;
}
const time = (s: Step) => s.to - s.from;

/** @param apart how much lower the left ankle is than the right one, in lengths of the trunk; null where one is not seen */
function stepsIn(times: number[], apart: (number | null)[]): Step[] {
  const at = times.filter((_, i) => apart[i] !== null), low = apart.filter(v => v !== null);
  const usual = low.length < 5 ? 0 : percentile(low.map(Math.abs), 80), level = APART * usual;
  if (usual < RUN_LIFT) return [];
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  const pause = gaps.map((ms, i) => ms > PAUSE && ms > LONGER * median(gaps.slice(Math.max(0, i - 5), i + 6)));

  const cuts: number[] = [];
  let last = -1;
  low.forEach((v, i) => {
    if (Math.abs(v) < level) return;
    if (last >= 0 && v * low[last] < 0) {
      // Where it passes through nought on the way
      let k = i - 1;
      while (low[k] * v > 0) k--;
      cuts.push(at[k] + low[k] / (low[k] - low[k + 1]) * gaps[k]);
    }
    last = i;
  });

  const ends = [times[0], ...cuts, times.at(-1)!];
  return ends.slice(1).map((to, k) => {
    const from = ends[k], inside = at.flatMap((t, i) => t >= from && t <= to ? [i] : []), heights = inside.map(i => Math.abs(low[i])), high = Math.max(...heights);
    let stays = 0, now = 0;
    for (let n = 1; n < inside.length; n++) {
      now = Math.min(heights[n - 1], heights[n]) >= level && !pause[inside[n] - 1] ? now + gaps[inside[n] - 1] : 0;
      stays = Math.max(stays, now);
    }
    return {
      from, to, whole: k > 0 && k < cuts.length, high, stays,
      humps: Math.max(1, findPeaks(heights, { prominence: 0.4 * high, height: 0, distance: 0 }).length),
    };
  });
}

/** The time of a step at the speed of the run, from strides that are alike; null where there are none. Left and right may differ. */
function stepOf(steps: Step[]): number | null {
  const strides = steps.slice(1).map((s, i) => s.whole && steps[i].whole ? time(s) + time(steps[i]) : 0);
  const run = (ms: number) => ms >= STRIDE[0] && ms <= STRIDE[1];
  const alike = strides.filter((ms, i) => run(ms) && [strides[i - 1], strides[i + 1]].some(next => next && run(next) && Math.abs(next / ms - 1) < 0.12));
  return alike.length ? median(alike) / 2 : null;
}

/** Null for a film at the speed of the run from the beginning to the end. */
export function tempoOf(times: number[], apart: (number | null)[]): Tempo | null {
  const steps = stepsIn(times, apart), own = stepOf(steps), step = own ?? USUAL_STEP, least = own ?? FAST_STEP;
  // By the steps of the run, where there are any: somebody may walk for most of the film
  const high = median(steps.filter(s => own === null || Math.abs(time(s) / own - 1) < 0.25).map(s => s.high));
  // Where the legs are taken for each other some steps look like one, but the feet come level in it as often as ever
  const slowed = steps.map(s => s.high >= AS_HIGH * high && s.stays >= STAYS * least && time(s) >= SLOW * least && time(s) >= 1.6 * least * s.humps);
  if (!slowed.includes(true)) return null;
  // Too little between two slowed parts to be a part of its own
  for (let i = slowed.indexOf(true), next: number; (next = slowed.indexOf(true, i + 1)) > 0; i = next)
    if (steps[next].from - steps[i].to < 3 * step) slowed.fill(true, i, next);
  // The speed changes little by little, at least over a step
  const slower = slowed.slice();
  for (const way of [1, -1]) steps.forEach((_, i) => {
    if (!slowed[i] || slowed[i + way] !== false) return;
    slower[i + way] = true;
    for (let k = i + 2 * way; steps[k] && time(steps[k]) >= SLOWER * step; k += way) slower[k] = true;
  });

  // How many times longer each lasts. One that is cut off is not shown whole: it takes as long as the one beside it
  const longer = steps.map((s, i) => {
    const beside = s.whole ? [] : [i - 1, i + 1].filter(n => slower[n]).map(n => time(steps[n]));
    return slower[i] ? Math.max(step, time(s), ...beside) / step : 1;
  });

  const clock: number[] = [], slow: boolean[] = [];
  let k = 0, before = 0;   // the step a frame is in, and the time of the runner until it
  for (const t of times) {
    while (t > steps[k].to && k + 1 < steps.length) before += time(steps[k]) / longer[k++];
    clock.push(before + (t - steps[k].from) / longer[k]);
    // With no step at the speed of the run there is nothing to tell times by
    slow.push(own === null || slower[k]);
  }
  return { clock, slow };
}
