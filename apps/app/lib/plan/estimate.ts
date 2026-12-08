import { isRepeat, isStructured, type Intensity, type Step, type StepKind, type Workout } from './types';

/**
 * What a planned workout comes to before it is run (COROS's Training Hub shows each workout's time, distance
 * and load): each step's pace from its intensity and the runner's values, its time from its distance or its
 * distance from its time, and its load by the load model of Settings. An estimate: a step held by the heart
 * rate is given the pace the runner tends to run at that heart rate by a rule (the model's choice, below), a
 * step ended at the lap button counts nothing and is counted apart.
 */

export type PlanLoadModel = 'trimpBanister' | 'trimpEdwards' | 'rtss' | 'powerTss';

/** The runner's values a plan is estimated by, each one known (anchorsOf fills those not set). */
export interface Anchors {
  /** s/km */
  thresholdPace: number;
  /** bpm, the lactate threshold */
  lthr: number;
  maxHr: number;
  restHr: number;
  /** W; null: none */
  thresholdPower: number | null;
  /** the boundaries of the runner's zones: heart rate (bpm, ascending), pace (s/km, the slowest first), power (W) */
  zones: { heartRate?: number[]; speed?: number[]; power?: number[] };
  load: PlanLoadModel;
  sex: 'male' | 'female';
}

/** Without a maximum heart rate: 190 bpm (the model's choice, as the default zones of Settings). */
export const DEFAULT_MAX_HR = 190;
/** Without a threshold pace or runs: 5:00/km (the model's choice). */
export const DEFAULT_THRESHOLD_PACE = 300;
/** The threshold pace from the runs' usual pace when none is set: 88 % of its time per km (the model's choice). */
export const THRESHOLD_OF_RUN_PACE = 0.88;

/** The values of a day with what is not known filled: the lactate threshold heart rate at 90 % of the maximum (the model's choice). */
export function anchorsOf(
  v: { restHr: number; maxHr: number | null; lthr: number | null; thresholdPace: number | null; thresholdPower: number | null; zones: Record<string, number[]> },
  opts: { load: PlanLoadModel; sex: 'male' | 'female'; runPace?: number | null },
): Anchors {
  const maxHr = v.maxHr ?? DEFAULT_MAX_HR;
  return {
    thresholdPace: v.thresholdPace ?? (opts.runPace ? Math.round(opts.runPace * THRESHOLD_OF_RUN_PACE) : DEFAULT_THRESHOLD_PACE),
    lthr: v.lthr ?? Math.round(maxHr * 0.9),
    maxHr,
    restHr: v.restHr,
    thresholdPower: v.thresholdPower,
    zones: { heartRate: v.zones.heartRate, speed: v.zones.speed, power: v.zones.power },
    load: opts.load,
    sex: opts.sex,
  };
}

/** A step's share of the threshold speed with no intensity asked (the model's choice): an easy run, a jog. */
const DEFAULT_SHARE: Record<StepKind, number> = { warmup: 0.72, run: 0.78, recovery: 0.65, cooldown: 0.72 };
/** The share of the threshold speed bounded (the model's choice): no walk, no sprint. */
const SHARE_RANGE: [number, number] = [0.5, 1.25];
const clamp = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, x));
const mid = (r: [number, number]) => (r[0] + r[1]) / 2;

/**
 * The middle of zone `z` (1 up) of boundaries in zone order: between its two boundaries, or beyond the first or
 * the last by `out` of it (the model's choice: 8 % for the open ends); null without boundaries.
 */
function zoneMiddle(boundaries: number[] | undefined, z: number, out: number): number | null {
  if (!boundaries?.length) return null;
  const n = boundaries.length + 1;
  const k = Math.min(Math.max(1, Math.round(z)), n);
  if (k === 1) return boundaries[0] * (1 - out);
  if (k === n) return boundaries[n - 2] * (1 + out);
  return (boundaries[k - 2] + boundaries[k - 1]) / 2;
}

/**
 * The share of the threshold speed a heart rate stands for (the model's choice): 60 % at 75 % of the lactate
 * threshold heart rate rising to 100 % at it, in a line; and back.
 */
export const shareOfHr = (hr: number, lthr: number): number => clamp(0.6 + ((hr / lthr - 0.75) / 0.25) * 0.4, SHARE_RANGE);
export const hrOfShare = (share: number, lthr: number): number => lthr * (0.75 + ((share - 0.6) / 0.4) * 0.25);

/** The heart rate a step asks for, bpm, or null when it asks for none. */
function hrAsked(i: Intensity, a: Anchors): number | null {
  if (i.range) return mid(i.range);
  if (i.percent) return (a.lthr * mid(i.percent)) / 100;
  if (i.zone !== undefined) return zoneMiddle(a.zones.heartRate, i.zone, 0.08) ?? (a.lthr * [0.72, 0.82, 0.9, 0.97, 1.03, 1.08][Math.min(5, Math.max(0, i.zone - 1))]);
  return null;
}

/** The share of the threshold speed a step asks for. */
export function shareOf(s: Step, a: Anchors): number {
  const i = s.intensity;
  if (!i) return DEFAULT_SHARE[s.kind];
  if (i.metric === 'pace' || i.metric === 'effort') {
    if (i.range) return clamp(a.thresholdPace / mid(i.range), SHARE_RANGE);
    if (i.percent) return clamp(mid(i.percent) / 100, SHARE_RANGE);
    if (i.zone !== undefined) {
      // Pace boundaries run from the slowest: beyond the first is slower, beyond the last faster.
      const pace = zoneMiddle(a.zones.speed, i.zone, -0.08);
      return clamp(pace ? a.thresholdPace / pace : [0.75, 0.85, 0.92, 1, 1.06, 1.12][Math.min(5, Math.max(0, i.zone - 1))], SHARE_RANGE);
    }
  }
  if (i.metric === 'hr') {
    const hr = hrAsked(i, a);
    if (hr) return shareOfHr(hr, a.lthr);
  }
  if (i.metric === 'power' && a.thresholdPower) {
    const w = i.range ? mid(i.range) : i.percent ? (a.thresholdPower * mid(i.percent)) / 100 : i.zone !== undefined ? zoneMiddle(a.zones.power, i.zone, 0.08) : null;
    if (w) return clamp(w / a.thresholdPower, SHARE_RANGE);
  }
  return DEFAULT_SHARE[s.kind];
}

/** A climb of trail running: run on a 10 % grade at two thirds of the speed (the model's choice). */
const CLIMB_GRADE = 0.1;
const CLIMB_SLOWER = 1.5;

export interface StepEstimate {
  /** s */
  seconds: number;
  /** m */
  metres: number;
  /** s/km */
  pace: number;
  share: number;
  load: number;
  /** ended at the lap button: counted as nothing */
  open: boolean;
}

/** The load of time at a share of the threshold speed, by the model. */
function loadOf(seconds: number, share: number, a: Anchors): number {
  if (a.load === 'rtss' || a.load === 'powerTss') return (seconds / 3600) * share * share * 100;
  const hr = hrOfShare(share, a.lthr);
  const minutes = seconds / 60;
  if (a.load === 'trimpEdwards') {
    const p = hr / a.maxHr;
    return minutes * (p >= 0.9 ? 5 : p >= 0.8 ? 4 : p >= 0.7 ? 3 : p >= 0.6 ? 2 : p >= 0.5 ? 1 : 0);
  }
  if (a.maxHr <= a.restHr) return 0;
  const r = clamp((hr - a.restHr) / (a.maxHr - a.restHr), [0, 1]);
  const [k, b] = a.sex === 'female' ? [0.86, 1.67] : [0.64, 1.92];
  return minutes * r * k * Math.exp(b * r);
}

export function estimateStep(s: Step, a: Anchors): StepEstimate {
  const share = shareOf(s, a);
  const pace = a.thresholdPace / share;
  let seconds = 0;
  let metres = 0;
  if (s.target === 'distance') { metres = s.value ?? 0; seconds = (metres / 1000) * pace; }
  else if (s.target === 'time') { seconds = s.value ?? 0; metres = (seconds / pace) * 1000; }
  else if (s.target === 'climb') { metres = (s.value ?? 0) / CLIMB_GRADE; seconds = (metres / 1000) * pace * CLIMB_SLOWER; }
  return { seconds, metres, pace, share, load: loadOf(seconds, share, a), open: s.target === 'open' };
}

/** The steps of a workout in the order they are run, each repeat written out. */
export function expand(w: Workout): Step[] {
  return w.sections.flatMap((s) => (isRepeat(s) ? Array.from({ length: Math.max(0, s.repeat) }, () => s.steps).flat() : [s]));
}

export interface WorkoutEstimate {
  seconds: number;
  metres: number;
  load: number;
  /** steps ended at the lap button, counted as nothing */
  open: number;
}

/** An easy share for a sport without steps (the model's choice): its minutes at 65 % of the threshold speed. */
const OTHER_SHARE = 0.65;

/** What a workout comes to; see the top of this file. A sport without steps: its minutes, no distance. */
export function estimate(w: Workout, a: Anchors): WorkoutEstimate {
  if (!isStructured(w.sport)) {
    const seconds = (w.minutes ?? 0) * 60;
    return { seconds, metres: 0, load: loadOf(seconds, OTHER_SHARE, a), open: 0 };
  }
  // A workout of COROS whose steps it did not give (a sport it keeps no steps of for its tools): COROS's own figures.
  if (!w.sections.length && w.coros?.seconds) return { seconds: w.coros.seconds, metres: w.coros.metres ?? 0, load: loadOf(w.coros.seconds, DEFAULT_SHARE.run, a), open: 0 };
  const out: WorkoutEstimate = { seconds: 0, metres: 0, load: 0, open: 0 };
  for (const s of expand(w)) {
    const e = estimateStep(s, a);
    out.seconds += e.seconds;
    out.metres += e.metres;
    out.load += e.load;
    if (e.open) out.open++;
  }
  return out;
}
