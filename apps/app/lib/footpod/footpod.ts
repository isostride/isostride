import { distance } from '@/lib/geo';
import { metricSeries, type Lap, type MetricInfo, type Samples } from '@/lib/kernel';
import { median } from '@/lib/stats';

/**
 * A foot pod's speed and distance judged against the GPS (ADR "Foot pod judged by straight GPS stretches",
 * need "Foot pod accuracy"): the runner's Stryd made the COROS watch's distance 2 to 9 % too long. On a
 * straight stretch the line between its ends is the distance run, so the pod's ratio to it there is its
 * error; a run's error is a line in the speed, drawn toward the model of the watch's runs nearest in time.
 */

/** The metrics only a Stryd gives: a run holding one has its speed and distance from the pod (COROS names no sensor in the file). */
export const POD_METRICS = ['dev.formPower', 'dev.airPower'] as const;
/** A stretch's length, s. */
export const STRETCH_SECONDS = 30;
/** The shortest straight line between a stretch's ends, m. */
export const STRETCH_MIN_METRES = 60;
/** How much longer than its straight line a stretch's path may be (over 5 s steps). */
export const STRAIGHT_PATH = 1.01;
/** The step of a stretch's path, s. */
const PATH_STEP = 5;
/** The longest gap between two samples of a stretch, s (a longer one is a pause). */
const STRETCH_GAP = 10;
/** The fewest straight stretches a run is judged by the GPS on. */
export const GPS_STRETCHES = 10;
/** The runs of the same watch, nearest in time, the model of a run is taken from. */
export const MODEL_RUNS = 20;
/** The weight of the model's line in stretches: the level and the slope (the slope wants many more stretches). */
const PRIOR_LEVEL = 20;
const PRIOR_SLOPE = 100;
/** The speed the line is written about, m/s (5:33/km). */
export const SPEED_REF = 3;
/** The ratio a correction holds to: a pod outside it is broken, not miscalibrated. */
const RATIO_LIMITS: [number, number] = [0.85, 1.15];
/**
 * A run of a Stryd whose watch took the speed from the GPS (the runner's "gdy jutro pobiegnie z gpsem?"): the watch's
 * distance then shares the GPS's noise, so its straight stretches lie tight on their line (0.33–0.60 % on the runner's
 * runs without a pod, a Stryd's 0.80–3.2 %) and level with it. At least this many stretches, a spread under GPS_SPREAD
 * and a level within GPS_LEVEL.
 */
const GPS_SOURCE_STRETCHES = 5;
const GPS_SPREAD = 0.007;
const GPS_LEVEL = 0.015;
/** The narrowest spread of a run's speeds its own slope is fitted on, m/s. */
const SLOPE_SPREAD = 0.4;

/** One straight stretch: the pod's speed on it, m/s, and the pod's distance over the GPS line. */
export interface PodStretch { v: number; ratio: number }

/** The pod's distance over the true one as a line in the pod's speed: ratio = a + b·(v − SPEED_REF), the speed held within vMin–vMax. */
export interface PodLine { a: number; b: number; vMin: number; vMax: number }

/** What a run's own stretches say of its pod (kept in derived/footpod.json for each run of a pod). */
export interface PodRun {
  id: string;
  startTime: string;
  device: string;
  /** the straight stretches the run's line rests on */
  stretches: number;
  /** the run's own line; null with no stretch */
  own: PodLine | null;
  /** whether the slope is the run's own (its speeds spread enough) or the model's */
  ownSlope: boolean;
  /** the median distance of the stretches' ratios from the line, a share */
  spread: number | null;
  /** the pod's mean speed in the run, m/s */
  speed: number;
  /** whether the run's file holds its speed and distance corrected by the pod's error */
  corrected?: boolean;
  /** the watch took the speed from the GPS, not from the pod: not corrected, left out of the model */
  gpsSpeed?: boolean;
}

/** derived/footpod.json: every run of a pod, what its stretches say. */
export interface FootpodFile {
  algorithmVersion: number;
  runs: PodRun[];
}

/** A run's pod as judged: by the GPS of its own stretches or by the model, the line its correction takes. */
export interface PodJudgement {
  /** by the run's own GPS, by the model, the speed itself from the GPS (nothing to correct), or nothing to judge by */
  basis: 'gps' | 'model' | 'gpsSpeed' | 'none';
  line: PodLine | null;
  /** the error at the run's mean speed, a share (0.068: 6.8 % too long); null with no line */
  error: number | null;
}

/** Whether a run's speed and distance come from a foot pod. */
export const hasPod = (metrics: Pick<MetricInfo, 'key'>[]): boolean => metrics.some((m) => (POD_METRICS as readonly string[]).includes(m.key));

/**
 * The run's straight stretches: STRETCH_SECONDS of samples, each with a GPS fix and a pod distance, no
 * pause, at least STRETCH_MIN_METRES between the ends, the path over 5 s steps at most STRAIGHT_PATH
 * times the line between the ends. Stretches follow one another without overlapping.
 */
export function straightStretches(s: Samples): PodStretch[] {
  const out: PodStretch[] = [];
  const point = (i: number) => ({ lat: s.lat[i]!, lon: s.lon[i]! });
  const usable = (i: number) => s.lat[i] !== null && s.lon[i] !== null && s.distance[i] !== null;
  let start = 0;
  while (start < s.t.length) {
    let end = start;
    while (end + 1 < s.t.length && s.t[end + 1] - s.t[start] <= STRETCH_SECONDS) end++;
    let whole = true;
    for (let j = start; j <= end && whole; j++) whole = usable(j) && (j === start || s.t[j] - s.t[j - 1] <= STRETCH_GAP);
    const seconds = s.t[end] - s.t[start];
    if (whole && seconds >= STRETCH_SECONDS - 5) {
      const line = distance(point(start), point(end));
      let path = 0;
      let prev = start;
      for (let j = start + 1; j <= end; j++) if (s.t[j] - s.t[prev] >= PATH_STEP || j === end) { path += distance(point(prev), point(j)); prev = j; }
      const pod = s.distance[end]! - s.distance[start]!;
      if (line >= STRETCH_MIN_METRES && path <= STRAIGHT_PATH * line && pod > 0) out.push({ v: pod / seconds, ratio: pod / line });
    }
    start = end + 1;
  }
  return out;
}

/** The weighted median of values. */
function weightedMedian(xs: { value: number; weight: number }[]): number | null {
  const s = xs.filter((x) => x.weight > 0 && Number.isFinite(x.value)).sort((a, b) => a.value - b.value);
  const total = s.reduce((n, x) => n + x.weight, 0);
  let seen = 0;
  for (const x of s) { seen += x.weight; if (seen >= total / 2) return x.value; }
  return null;
}

/** Theil–Sen slope: the median of the slopes between every two stretches of different speeds. */
function theilSen(xs: PodStretch[]): number | null {
  const slopes: number[] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const dv = xs[j].v - xs[i].v;
    if (Math.abs(dv) > 0.05) slopes.push((xs[j].ratio - xs[i].ratio) / dv);
  }
  return median(slopes);
}

/** A run's own line from its stretches: the slope by Theil–Sen where its speeds spread enough, the level the median of what is left. */
export function ownLine(stretches: PodStretch[]): { line: PodLine; ownSlope: boolean; spread: number } | null {
  if (!stretches.length) return null;
  const vs = stretches.map((x) => x.v);
  const vMin = Math.min(...vs);
  const vMax = Math.max(...vs);
  const slope = vMax - vMin >= SLOPE_SPREAD && stretches.length >= GPS_STRETCHES ? theilSen(stretches) : null;
  const b = slope ?? 0;
  const a = median(stretches.map((x) => x.ratio - b * (x.v - SPEED_REF)))!;
  const spread = median(stretches.map((x) => Math.abs(x.ratio - a - b * (x.v - SPEED_REF))))!;
  return { line: { a, b, vMin, vMax }, ownSlope: slope !== null, spread };
}

/** What a run's own stretches say of its pod; null for a run without one. */
export function podRun(run: { id: string; startTime: string; device: string; metrics: Pick<MetricInfo, 'key'>[]; samples: Samples; distance: number; duration: number }): PodRun | null {
  if (!hasPod(run.metrics)) return null;
  const stretches = straightStretches(run.samples);
  const own = ownLine(stretches);
  const gpsSpeed = !!own && stretches.length >= GPS_SOURCE_STRETCHES && own.spread < GPS_SPREAD && Math.abs(own.line.a - 1) <= GPS_LEVEL;
  return {
    id: run.id, startTime: run.startTime, device: run.device, stretches: stretches.length,
    own: own?.line ?? null, ownSlope: own?.ownSlope ?? false, spread: own?.spread ?? null,
    speed: run.duration > 0 ? run.distance / run.duration : SPEED_REF,
    ...(gpsSpeed ? { gpsSpeed: true } : {}),
  };
}

/**
 * The model of a run's pod: the weighted medians of the levels and slopes of the MODEL_RUNS runs of the same
 * watch nearest in time judged by the GPS (each weighted by its stretches); null when the watch has none.
 */
export function modelLine(run: Pick<PodRun, 'id' | 'startTime' | 'device'>, all: PodRun[]): PodLine | null {
  const at = Date.parse(run.startTime);
  const near = all
    .filter((r) => r.id !== run.id && r.device === run.device && r.own && r.stretches >= GPS_STRETCHES && !r.gpsSpeed)
    .sort((x, y) => Math.abs(Date.parse(x.startTime) - at) - Math.abs(Date.parse(y.startTime) - at))
    .slice(0, MODEL_RUNS);
  if (!near.length) return null;
  const a = weightedMedian(near.map((r) => ({ value: r.own!.a, weight: r.stretches })))!;
  const sloped = near.filter((r) => r.ownSlope);
  const b = weightedMedian(sloped.map((r) => ({ value: r.own!.b, weight: r.stretches }))) ?? 0;
  return { a, b, vMin: Math.min(...near.map((r) => r.own!.vMin)), vMax: Math.max(...near.map((r) => r.own!.vMax)) };
}

/** The ratio of a line at a speed, the speed held within the line's speeds, the ratio within RATIO_LIMITS. */
export function ratioAt(line: PodLine, v: number): number {
  const held = Math.min(Math.max(v, line.vMin), line.vMax);
  return Math.min(Math.max(line.a + line.b * (held - SPEED_REF), RATIO_LIMITS[0]), RATIO_LIMITS[1]);
}

/**
 * A run's pod as judged: its own line drawn toward the model in proportion to its stretches (the level with
 * the weight of PRIOR_LEVEL stretches, the slope of PRIOR_SLOPE), by the GPS with at least GPS_STRETCHES,
 * otherwise by the model; with neither, none. A run whose speed came from the GPS is not judged: nothing to correct.
 */
export function judge(run: PodRun, all: PodRun[]): PodJudgement {
  if (run.gpsSpeed) return { basis: 'gpsSpeed', line: null, error: run.own ? run.own.a - 1 : null };
  const model = modelLine(run, all);
  const own = run.own;
  const n = run.stretches;
  let line: PodLine | null;
  if (own && model) {
    const nb = run.ownSlope ? n : 0;
    line = {
      a: (n * own.a + PRIOR_LEVEL * model.a) / (n + PRIOR_LEVEL),
      b: (nb * own.b + PRIOR_SLOPE * model.b) / (nb + PRIOR_SLOPE),
      vMin: Math.min(own.vMin, model.vMin), vMax: Math.max(own.vMax, model.vMax),
    };
  } else line = own && n >= GPS_STRETCHES ? own : model ?? own;
  const basis = !line ? 'none' : n >= GPS_STRETCHES ? 'gps' : 'model';
  return { basis, line, error: line ? ratioAt(line, run.speed) - 1 : null };
}

/** Every pod run judged, by id. */
export function judgeAll(runs: PodRun[]): Map<string, PodJudgement> {
  return new Map(runs.map((r) => [r.id, judge(r, runs)]));
}

/** A watch's pod in sum: its runs' median error, how many judged by the GPS and by the model. */
export function watchSummary(runs: PodRun[], judged: Map<string, PodJudgement>): { device: string; runs: number; gps: number; model: number; gpsSpeed: number; error: number | null }[] {
  const devices = [...new Set(runs.map((r) => r.device))].sort();
  return devices.map((device) => {
    const mine = runs.filter((r) => r.device === device).map((r) => judged.get(r.id)!);
    return {
      device, runs: mine.length,
      gps: mine.filter((j) => j.basis === 'gps').length,
      model: mine.filter((j) => j.basis === 'model').length,
      gpsSpeed: mine.filter((j) => j.basis === 'gpsSpeed').length,
      // The pod's error: the runs of the GPS's speed say nothing of it.
      error: median(mine.flatMap((j) => (j.error === null || j.basis === 'gpsSpeed' ? [] : [j.error]))),
    };
  });
}

/** The speed-like metrics the watch takes from the pod, corrected with its speed: COROS' effort pace (m/s). */
const POD_SPEEDS = ['effortPace'];

/**
 * A run's samples, laps and distance with the pod's speed corrected: each speed sample divided by the ratio at
 * its speed, each step of the distance by the ratio at the speed of the step; the laps' distances from the
 * corrected distance at their ends, the run's distance scaled as its samples' distance is; the step length from the
 * corrected speed and the cadence, the vertical ratio from it. Power, cadence, ground contact, oscillation as recorded.
 */
export function corrected(run: { samples: Samples; laps: Lap[]; distance: number }, line: PodLine): { samples: Samples; laps: Lap[]; distance: number } {
  const s = run.samples;
  const speed = metricSeries(s, 'speed');
  const values: Samples['values'] = { ...s.values };
  const ratio = (i: number, step: number | null): number => {
    const v = speed[i] ?? step;
    return v === null ? ratioAt(line, SPEED_REF) : ratioAt(line, v);
  };
  if (s.values.speed) values.speed = s.values.speed.map((v, i) => (v === null ? null : v / ratio(i, null)));
  for (const k of POD_SPEEDS) if (s.values[k]) values[k] = s.values[k]!.map((v, i) => (v === null ? null : v / ratio(i, null)));
  // The step length the watch takes from the pod's speed (the runner's "dlugosc kroku ?": as the speed × 60 / cadence
  // with the Stryd until May 2026, with a constant 13.3 % less since): the corrected speed × 60 / cadence, in mm; where
  // the cadence is missing, the recorded one divided by the ratio. The vertical ratio, the oscillation over it, with it.
  const cadence = metricSeries(s, 'cadence');
  const step = s.values.stepLength;
  if (step) {
    values.stepLength = step.map((x, i) => {
      if (x === null) return null;
      const v = values.speed?.[i] ?? null;
      const c = cadence[i];
      return v !== null && c !== null && c > 0 ? Math.round((v * 60 * 1000) / c) : x / ratio(i, null);
    });
    const oscillation = metricSeries(s, 'verticalOscillation');
    if (s.values.verticalRatio) values.verticalRatio = s.values.verticalRatio.map((r, i) => {
      const was = step[i];
      const now = values.stepLength![i];
      if (r === null || now === null || now <= 0) return r;
      const o = oscillation[i];
      return o !== null ? Math.round((o / now) * 1000) / 10 : was ? Math.round(r * (was / now) * 10) / 10 : r;
    });
  }
  const dist: (number | null)[] = [];
  let raw: number | null = null;
  let done: number | null = null;
  for (let i = 0; i < s.t.length; i++) {
    const d = s.distance[i];
    if (d === null) { dist.push(null); continue; }
    if (raw === null || done === null) { done = d; raw = d; dist.push(d); continue; }
    const dt = i > 0 ? s.t[i] - s.t[i - 1] : 0;
    const stepSpeed = dt > 0 ? (d - raw) / dt : null;
    done += (d - raw) / ratio(i, stepSpeed);
    raw = d;
    dist.push(done);
  }
  const samples: Samples = { ...s, distance: dist, values };
  // The corrected distance at a time: that of the last sample at or before it.
  const at = (time: number): number | null => {
    let found: number | null = null;
    for (let i = 0; i < s.t.length && s.t[i] <= time; i++) if (dist[i] !== null) found = dist[i];
    return found;
  };
  const firstRaw = s.distance.find((d) => d !== null) ?? null;
  const lastRaw = [...s.distance].reverse().find((d) => d !== null) ?? null;
  const lastDone = [...dist].reverse().find((d) => d !== null) ?? null;
  const scale = firstRaw !== null && lastRaw !== null && lastDone !== null && lastRaw > firstRaw ? (lastDone - firstRaw) / (lastRaw - firstRaw) : 1 / ratioAt(line, SPEED_REF);
  const laps = run.laps.map((l) => {
    const a = at(l.start);
    const b = at(l.end);
    return { ...l, distance: a !== null && b !== null && b >= a && l.distance > 0 ? b - a : l.distance * scale };
  });
  return { samples, laps, distance: run.distance * scale };
}
