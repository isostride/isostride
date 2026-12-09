import type { Lap } from '@/lib/kernel';
import { expand } from './estimate';
import { newId } from './schedule';
import { type Intensity, type IntensityMetric, type Section, type Step, type StepKind, type Workout } from './types';

/**
 * A workout's steps and a run's laps as one structure (the runner's "czy trening to nie jest rodzaj segmentu? .. zastanawiam sie
 * nad ujednoliceniem", answered "tak zrob 1,2,3,4"): a watch laps a run at each step of the workout it follows, so the steps
 * written out are the layout of laps the segments of Analysis find runs by (lib/blocks PatternLap, the same shape), and a run's
 * laps read back are a workout's steps.
 */

/** One lap of a layout: set by time or distance, or free (a warm-up to the lap button); the reps are its efforts. */
export interface LayoutLap {
  kind: 'time' | 'distance' | 'free';
  /** s or m; 0 for a free lap */
  target: number;
  effort: boolean;
}

/**
 * How far a run's lap may differ from its step and still follow it (the model's choice): a tenth, since a step of distance ends
 * where the watch's GPS says (the runner's 14 km of a long run lapped at 13.3 km); a step of time ends on the second.
 */
export const WORKOUT_TOLERANCE = 0.1;

/**
 * A workout's layout of laps, a lap a step as the watch laps it: the steps of the run its reps, set by their time or distance; the
 * warm-up and the cool-down free (the runner ends them at the lap button as often as at their distance: 1.84 km of 2 km), and so a
 * step ended at the lap button or by a climb.
 */
export function workoutLayout(w: Workout): LayoutLap[] {
  return expand(w).map((s) => {
    const free = s.kind === 'warmup' || s.kind === 'cooldown' || (s.target !== 'time' && s.target !== 'distance') || !(s.value && s.value > 0);
    return free ? { kind: 'free', target: 0, effort: s.kind === 'run' } : { kind: s.target as 'time' | 'distance', target: s.value!, effort: s.kind === 'run' };
  });
}

/** Whether a layout has reps worth comparing rep by rep: two steps or more, one of them a rep set by its length. */
export const comparable = (layout: LayoutLap[]): boolean => layout.length >= 2 && layout.some((l) => l.effort && l.kind !== 'free');

/** Whether a run's laps follow a workout's layout: as many laps as steps, each set step's lap within WORKOUT_TOLERANCE of it. */
export function followsWorkout(laps: Pick<Lap, 'duration' | 'distance'>[], layout: LayoutLap[]): boolean {
  return laps.length === layout.length && layout.every((p, i) => {
    if (p.kind === 'free') return true;
    const v = p.kind === 'time' ? laps[i].duration : laps[i].distance;
    return Math.abs(v - p.target) <= p.target * WORKOUT_TOLERANCE;
  });
}

/** How close a lap ends to a whole step: on the second of a whole 5 s for a time, within 1.5 % of a whole 100 m for a distance. */
const TIME_STEP = 5;
const TIME_FIT = 1;
const DISTANCE_STEP = 100;
const DISTANCE_FIT = 0.015;
/** A rep runs at least this much faster than the run's mean pace (the model's choice). */
const REP_FASTER = 0.03;
/** A rep's pace asked as its own, rounded to 5 s, and this many seconds either side of it, s/km (the model's choice). */
const PACE_ROUND = 5;
const PACE_BAND = 5;

/**
 * How a lap ended: at a whole time or a whole distance, whichever it ends the closer to (a lap of 600.0 s of 2302 m was a time;
 * one of 1000 m in 3:56 a distance), else at the lap button.
 */
function targetOf(lap: Pick<Lap, 'duration' | 'distance'>): Pick<Step, 'target' | 'value'> {
  const time = Math.round(lap.duration / TIME_STEP) * TIME_STEP;
  const metres = Math.round(lap.distance / DISTANCE_STEP) * DISTANCE_STEP;
  const timeOff = time > 0 && Math.abs(lap.duration - time) <= TIME_FIT ? Math.abs(lap.duration - time) / time : null;
  const distanceOff = metres > 0 && Math.abs(lap.distance - metres) <= metres * DISTANCE_FIT ? Math.abs(lap.distance - metres) / metres : null;
  if (timeOff === null && distanceOff === null) return { target: 'open' };
  return distanceOff !== null && (timeOff === null || distanceOff < timeOff) ? { target: 'distance', value: metres } : { target: 'time', value: time };
}

const sameStep = (a: Step, b: Step) => JSON.stringify(a) === JSON.stringify(b);

/** Steps one after another as sections: a pair of a rep and its recovery run again and again made a repeat. */
function grouped(steps: Step[]): Section[] {
  const out: Section[] = [];
  let i = 0;
  while (i < steps.length) {
    const [a, b] = [steps[i], steps[i + 1]];
    if (a?.kind === 'run' && b?.kind === 'recovery') {
      let n = 1;
      while (steps[i + 2 * n] && steps[i + 2 * n + 1] && sameStep(steps[i + 2 * n], a) && sameStep(steps[i + 2 * n + 1], b)) n++;
      if (n >= 2) { out.push({ repeat: n, steps: [a, b] }); i += 2 * n; continue; }
    }
    out.push(a);
    i++;
  }
  return out;
}

/**
 * A run's laps read as a workout (the third of the proposal the runner took): the laps faster than the run's mean pace by 3 % its reps, the
 * laps before the first the warm-up, after the last the cool-down, between them the recoveries; each step ended as its lap ended
 * (targetOf), a rep asked its own pace, those alike one pace; a rep and its recovery run again and again one repeat. Null for a run
 * without reps.
 */
export function workoutOfLaps(laps: Pick<Lap, 'duration' | 'distance'>[], name: string): Workout | null {
  const metres = laps.reduce((s, l) => s + l.distance, 0);
  const seconds = laps.reduce((s, l) => s + l.duration, 0);
  if (laps.length < 2 || !(metres > 0)) return null;
  const mean = seconds / metres;
  const rep = laps.map((l) => l.distance > 0 && l.duration / l.distance < mean * (1 - REP_FASTER));
  const first = rep.indexOf(true);
  const last = rep.lastIndexOf(true);
  if (first < 0) return null;
  // i18n-ignore: step kinds, not texts
  const kinds: StepKind[] = laps.map((_, i) => (rep[i] ? 'run' : i < first ? 'warmup' : i > last ? 'cooldown' : 'recovery'));
  const ends = laps.map(targetOf);
  // The lap right after the last rep ended as the recoveries between the reps, with laps after it: the last recovery, not the cool-down.
  const between = new Set(kinds.flatMap((k, i) => (k === 'recovery' ? [JSON.stringify(ends[i])] : [])));
  if (last + 2 < laps.length && between.has(JSON.stringify(ends[last + 1]))) kinds[last + 1] = 'recovery';
  // The reps ended alike asked one pace: their mean.
  const paceOf = new Map<string, number>();
  for (const key of new Set(laps.flatMap((_, i) => (rep[i] ? [JSON.stringify(ends[i])] : [])))) {
    const same = laps.filter((_, i) => rep[i] && JSON.stringify(ends[i]) === key);
    const pace = (same.reduce((s, l) => s + l.duration, 0) / same.reduce((s, l) => s + l.distance, 0)) * 1000;
    paceOf.set(key, Math.round(pace / PACE_ROUND) * PACE_ROUND);
  }
  const steps: Step[] = laps.map((_, i) => {
    const step: Step = { kind: kinds[i], ...ends[i] };
    if (!rep[i]) return step;
    const p = paceOf.get(JSON.stringify(ends[i]))!;
    return { ...step, intensity: { metric: 'pace', range: [p - PACE_BAND, p + PACE_BAND] } };
  });
  return { id: newId('w'), name, description: '', sport: 'run', sections: grouped(steps) };
}

/** What a step's intensity is checked by: heart rate in bpm, pace and effort pace in s/km, power in W; an end left null is open. */
export interface IntensityRange {
  metric: IntensityMetric;
  /** the lower value: bpm, W, or the faster pace */
  lo: number | null;
  /** the higher value: bpm, W, or the slower pace */
  hi: number | null;
}

/** The runner's values a step's intensity is read by: those set, not estimated (no check from a guess). */
export interface IntensityBasis {
  /** s/km */
  thresholdPace: number | null;
  /** bpm */
  lthr: number | null;
  thresholdPower: number | null;
  /** the boundaries of the zones: heart rate and power ascending, pace in s/km the slowest first */
  zones: { heartRate?: number[]; speed?: number[]; power?: number[] };
}

/** Zone z (1 up) of boundaries in zone order: between its two, open beyond the first or the last. */
function zoneBounds(b: number[] | undefined, z: number): [number | null, number | null] | null {
  if (!b?.length) return null;
  const k = Math.min(Math.max(1, Math.round(z)), b.length + 1);
  return [k === 1 ? null : b[k - 2], k === b.length + 1 ? null : b[k - 1]];
}

const ordered = (a: number | null, b: number | null): [number | null, number | null] => (a !== null && b !== null && a > b ? [b, a] : [a, b]);

/**
 * The values a step's intensity asks for (the fourth of the proposal the runner took, "tak zrob 1,2,3,4"): its range as it is, a percent of the
 * threshold (heart rate of the lactate threshold, the threshold pace, the threshold power), or a zone of Settings; null when the
 * basis does not tell it.
 */
export function intensityRange(i: Intensity, basis: IntensityBasis): IntensityRange | null {
  const pace = i.metric === 'pace' || i.metric === 'effort';
  if (i.range) { const [lo, hi] = ordered(i.range[0], i.range[1]); return { metric: i.metric, lo, hi }; }
  if (i.percent) {
    const of = pace ? basis.thresholdPace : i.metric === 'hr' ? basis.lthr : basis.thresholdPower;
    if (!of) return null;
    // A percent of the threshold pace is of its speed: 110 % is faster.
    const [a, b] = pace ? [(of * 100) / i.percent[1], (of * 100) / i.percent[0]] : [(of * i.percent[0]) / 100, (of * i.percent[1]) / 100];
    const [lo, hi] = ordered(a, b);
    return { metric: i.metric, lo, hi };
  }
  if (i.zone !== undefined) {
    const z = zoneBounds(pace ? basis.zones.speed : i.metric === 'hr' ? basis.zones.heartRate : basis.zones.power, i.zone);
    if (!z) return null;
    // Pace boundaries run from the slowest: a zone's first boundary is its slower end.
    return pace ? { metric: i.metric, lo: z[1], hi: z[0] } : { metric: i.metric, lo: z[0], hi: z[1] };
  }
  return null;
}

/** How a lap held its step's intensity: within it, under it (slower, lower), over it (faster, higher). */
export type Held = 'within' | 'under' | 'over';

/** Whether a value (bpm, W, or a pace in s/km) lies in the range asked; a pace under the range's lower end is over it, faster. */
export function heldOf(r: IntensityRange, value: number): Held {
  const pace = r.metric === 'pace' || r.metric === 'effort';
  // i18n-ignore: how it held, not a text
  if (r.lo !== null && value < r.lo) return pace ? 'over' : 'under';
  // i18n-ignore: how it held, not a text
  if (r.hi !== null && value > r.hi) return pace ? 'under' : 'over';
  // i18n-ignore: how it held, not a text
  return 'within';
}

/** The steps of a workout written out, with each rep's number among the reps and their count ("rep 3 of 6"). */
export function stepsInOrder(w: Workout): { step: Step; rep: number | null; reps: number }[] {
  const steps = expand(w);
  const reps = steps.filter((s) => s.kind === 'run').length;
  let n = 0;
  return steps.map((step) => ({ step, rep: step.kind === 'run' ? ++n : null, reps }));
}

