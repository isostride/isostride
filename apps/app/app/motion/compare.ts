/** Two analyses side by side: which two, and which moment of one belongs to which of the other. Apart from any page. */
import type { ChartsData, Summary } from '@isostride/core/motion';
import { startOf } from './timeline';
import { doubtful } from './words';

/**
 * The two to show, the one recorded earlier first where they were not both named. `all`: the one recorded last first.
 * Beside one goes the nearest before it whose results compare with it, else the nearest after it, else any.
 */
export function pairOf(all: Summary[], a: string | null, b: string | null): [string, string] | null {
  if (a !== null && b !== null && a !== b) return [a, b];
  const usable = all.filter(s => !s.damaged), named = a ?? b;
  const one = named === null ? usable.find(s => !doubtful(s)) ?? usable[0] : usable.find(s => s.id === named);
  // One that is gone is still named, so that the screen can say so
  if (!one) return named !== null && usable.length ? [named, usable[0].id] : null;
  const at = usable.indexOf(one), near = [...usable.slice(at + 1), ...usable.slice(0, at).reverse()];
  const other = near.find(s => s.view === one.view && s.slowMotion === one.slowMotion && !doubtful(s)) ?? near[0];
  if (!other) return null;
  return usable.indexOf(other) > at ? [other.id, one.id] : [one.id, other.id];
}

/** Times of landings of the same foot in both, in seconds of each video. */
type Landings = [a: number, b: number][];

/** In turn from the first foot both have. Where one lacks a landing, so that a foot lands twice on end, the other's is left out. */
export function sameLandings(a: ChartsData, b: ChartsData): Landings {
  const landings = ({ rows, events = [] }: ChartsData) => events.filter(e => !e.s.startsWith('T')).sort((x, y) => x.f - y.f).map(e => ({ foot: e.s, t: rows[e.f].t }));
  const one = landings(a), two = landings(b), found: Landings = [];
  let i = 0, j = one.length ? two.findIndex(l => l.foot === one[0].foot) : -1;
  if (j < 0) { j = 0; i = two.length ? one.findIndex(l => l.foot === two[0].foot) : -1; }
  if (i < 0) return [];
  while (i < one.length && j < two.length) {
    if (one[i].foot === two[j].foot) found.push([one[i++].t, two[j++].t]);
    else if (one[i].foot === one[i - 1]?.foot) j++;
    else i++;
  }
  return found;
}

export interface InStep {
  /** In seconds of the first video: the part that both have. */
  from: number;
  to: number;
  start: number;
  /** The landings both have, in seconds of the first video. */
  landings: number[];
  /** Where the second is when the first is at a time, and how many times faster it has to go to keep in step. */
  at: (time: number) => { time: number; rate: number };
}

/**
 * The second video in step with the first: at each landing both feet land, and between two landings its time runs evenly.
 * One step before the first of them and after the last is shown too, no more, as further off the steps would come apart.
 * With a single one, or none, both go at their own speed.
 */
export function inStep(a: ChartsData, b: ChartsData): InStep {
  const pairs = sameLandings(a, b), n = pairs.length;
  const known: Landings = n ? pairs : [[a.rows[startOf(a)].t, b.rows[startOf(b)].t]];
  const rateOf = (i: number) => n > 1 ? (pairs[i + 1][1] - pairs[i][1]) / (pairs[i + 1][0] - pairs[i][0]) : 1;
  const step = (i: number) => n > 1 ? pairs[i + 1][0] - pairs[i][0] : Infinity;
  const [firstA, firstB] = known[0], [lastA, lastB] = known.at(-1)!, last = Math.max(0, n - 2);
  return {
    from: Math.max(a.rows[0].t, firstA - Math.min(step(0), (firstB - b.rows[0].t) / rateOf(0))),
    to: Math.min(a.rows.at(-1)!.t, lastA + Math.min(step(last), (b.rows.at(-1)!.t - lastB) / rateOf(last))),
    start: firstA,
    landings: pairs.map(p => p[0]),
    at: time => {
      const after = pairs.findIndex(p => p[0] > time), i = after < 0 ? last : Math.min(last, Math.max(0, after - 1)), rate = rateOf(i);
      return { time: known[i][1] + (time - known[i][0]) * rate, rate };
    },
  };
}
