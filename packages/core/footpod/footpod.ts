import { ellipsoidDistance as distance } from '@isostride/core/geo';
import { metricSeries, type Lap, type MetricInfo, type PodCorrection, type Samples } from '@isostride/core/kernel';
import { median } from '@isostride/core/stats';

/**
 * A foot pod's speed and distance judged against the GPS (ADR "Foot pod judged by straight GPS stretches",
 * need "Foot pod accuracy"): the runner's Stryd made the COROS watch's distance 2 to 9 % too long. On a
 * straight stretch the line between its ends (on the WGS84 ellipsoid, a slight bend allowed for) is the distance run,
 * so the pod's ratio to it there is its error; a run's error is a line in the speed, drawn toward the model of the watch's runs nearest in time.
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
/**
 * How much a stretch's line is lengthened for its bend: the line times 1 + CURVE_K × (path over line − 1). The GPS
 * smooths a bend, so the way run is longer than its path over 5 s steps shows. The model's choice from the runner's
 * 118 runs judged by the GPS: a stretch's error rose by 1.9 × its bend with the speed held (a bend of 0.5 %, the error
 * 1 % higher, the run's error 0.4 % too high); with 2 the error no longer goes with the bend, for the Stryd's runs and
 * for the watch's own GPS distance alike.
 */
export const CURVE_K = 2;
/** The speed the line is written about, m/s (5:33/km). */
export const SPEED_REF = 3;
/** The ratio a correction holds to: a pod outside it is broken, not miscalibrated. */
const RATIO_LIMITS: [number, number] = [0.85, 1.15];
/**
 * A run of a Stryd whose watch took the speed from the GPS (a run with the watch set to GPS speed): the watch's
 * distance then shares the GPS's noise, so its straight stretches lie tight on their line (0.33–0.60 % on the runner's
 * runs without a pod, a Stryd's 0.80–3.2 %) and level with it. At least this many stretches, a spread under GPS_SPREAD
 * and a level within GPS_LEVEL.
 */
const GPS_SOURCE_STRETCHES = 5;
const GPS_SPREAD = 0.007;
const GPS_LEVEL = 0.015;
/** The narrowest spread of a run's speeds its own slope is fitted on, m/s. */
const SLOPE_SPREAD = 0.4;
/**
 * A step in the pod's level that starts a new calibration period (the runner changed the factor in the watch, to 104,
 * which the FIT file does not say): a run judged by its GPS, and the next one, both more than this
 * off the level of the period's runs before them, on the same side. The model's choice: the runner's runs of one period
 * lie within ±3.5 % of its level, the factor changed on 9 Dec 2026 moved it by −8 %.
 */
export const CALIBRATION_STEP = 0.04;

/** One straight stretch: its start in the run, s, the pod's speed on it, m/s, and the pod's distance over the GPS line. */
export interface PodStretch { t: number; v: number; ratio: number }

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
  /** the file holds a metric only a Stryd gives: the pod was worn (for the dates offered when one is added to the gear) */
  stryd?: boolean;
  /** the watch's distance lies on the GPS line as only the GPS's own does: the watch took the speed from the GPS */
  gpsSpeed?: boolean;
  /** the correction the run's file holds now; left out: as recorded */
  applied?: PodApplied;
  /**
   * what the run was last judged by (core/pipeline applyFootPods), corrected or not: the run's page says it; the line it
   * takes and the model's line it was drawn toward, for the chart of the run's stretches (a file written before has neither)
   */
  judged?: { basis: PodBasis; podId: string | null; error: number | null; group?: PodGroup; line?: PodLine | null; model?: PodLine | null };
}

/** The correction a run's file was written with: the pod, what it was judged by, its error and line. */
export type PodApplied = PodCorrection;

/** derived/footpod.json: every run, what its straight stretches say of the watch's distance. */
export interface FootpodFile {
  algorithmVersion: number;
  runs: PodRun[];
}

/**
 * What a run's speed and distance were judged by: the pod's runs' GPS, the model of the pod's runs nearest in time; or no
 * correction: the watch's own speed (no pod), the GPS's speed though the pod
 * was worn (found in the data), nothing to judge by.
 */
export type PodBasis = 'gps' | 'model' | 'watch' | 'gpsSpeed' | 'none';

/**
 * The foot pod of a run as the gear says (core/gear footPodOf): its id and name, and whether set on the run; the run's
 * shoes (core/gear shoesOf), which the run is judged apart by (no factor to type: the runner does not want to enter the current calibration).
 */
export interface PodOfRun {
  pod: { id: string; name: string } | null;
  overridden: boolean;
  shoesId?: string | null;
}

/**
 * The runs a run's pod is judged with (a Stryd's calibration is set per pair of shoes, each pair its own, so only the shoes
 * split the runs and the error comes from the GPS): those of its pod and watch in the same shoes, and of its calibration period among those.
 */
export interface PodGroup { device: string; shoesId: string | null; period: string }

/** A run's pod as judged, the line its correction takes. */
export interface PodJudgement {
  basis: PodBasis;
  /** the pod judged (null: the watch's own speed) */
  podId: string | null;
  line: PodLine | null;
  /** the model of the pod's runs the run's own line was drawn toward; null with none (byGps gives it) */
  model?: PodLine | null;
  /** the error at the run's mean speed, a share (0.068: 6.8 % too long); null with no line */
  error: number | null;
  /** the runs it was judged with (judgeAll gives it) */
  group?: PodGroup;
}

/** Whether a judgement corrects the run. */
export const corrects = (j: PodJudgement): j is PodJudgement & { line: PodLine; error: number; podId: string } =>
  j.line !== null && j.error !== null && j.podId !== null && (j.basis === 'gps' || j.basis === 'model');

/** Whether a run's speed and distance come from a foot pod. */
export const hasPod = (metrics: Pick<MetricInfo, 'key'>[]): boolean => metrics.some((m) => (POD_METRICS as readonly string[]).includes(m.key));

/**
 * The run's straight stretches: STRETCH_SECONDS of samples, each with a GPS fix and a pod distance, no
 * pause, at least STRETCH_MIN_METRES between the ends, the path over 5 s steps at most STRAIGHT_PATH
 * times the line between the ends. Stretches follow one another without overlapping. The line and the path on the
 * WGS84 ellipsoid (the sphere made a line 0.06–0.32 % short); the distance run the line lengthened for its bend (CURVE_K).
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
      if (line >= STRETCH_MIN_METRES && path <= STRAIGHT_PATH * line && pod > 0) out.push({ t: s.t[start], v: pod / seconds, ratio: pod / (line * (1 + CURVE_K * (path / line - 1))) });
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

/** What a run's straight stretches say of the watch's distance (every run: the gear says later which had a pod). */
export function podRun(run: { id: string; startTime: string; device: string; metrics: Pick<MetricInfo, 'key'>[]; samples: Samples; distance: number; duration: number }): PodRun {
  const stretches = straightStretches(run.samples);
  const own = ownLine(stretches);
  const gpsSpeed = !!own && stretches.length >= GPS_SOURCE_STRETCHES && own.spread < GPS_SPREAD && Math.abs(own.line.a - 1) <= GPS_LEVEL;
  return {
    id: run.id, startTime: run.startTime, device: run.device, stretches: stretches.length,
    own: own?.line ?? null, ownSlope: own?.ownSlope ?? false, spread: own?.spread ?? null,
    speed: run.duration > 0 ? run.distance / run.duration : SPEED_REF,
    ...(hasPod(run.metrics) ? { stryd: true } : {}),
    ...(gpsSpeed ? { gpsSpeed: true } : {}),
  };
}

/**
 * The model of a run's pod: the weighted medians of the levels and slopes of the MODEL_RUNS runs of the same pod and
 * watch nearest in time judged by their own GPS (each weighted by its stretches); null when there are none. The level
 * from `levels`, the runs of the run's calibration period (calibrationPeriods), the slope from the whole group: a factor
 * changed in the watch moves the level, not how the error goes with the speed.
 */
export function modelLine(run: Pick<PodRun, 'id' | 'startTime'>, group: PodRun[], levels: PodRun[] = group): PodLine | null {
  const at = Date.parse(run.startTime);
  const nearest = (rs: PodRun[]) => rs
    .filter((r) => r.id !== run.id && r.own && r.stretches >= GPS_STRETCHES)
    .sort((x, y) => Math.abs(Date.parse(x.startTime) - at) - Math.abs(Date.parse(y.startTime) - at))
    .slice(0, MODEL_RUNS);
  const near = nearest(levels);
  if (!near.length) return null;
  const a = weightedMedian(near.map((r) => ({ value: r.own!.a, weight: r.stretches })))!;
  const sloped = nearest(group).filter((r) => r.ownSlope);
  const b = weightedMedian(sloped.map((r) => ({ value: r.own!.b, weight: r.stretches }))) ?? 0;
  return { a, b, vMin: Math.min(...near.map((r) => r.own!.vMin)), vMax: Math.max(...near.map((r) => r.own!.vMax)) };
}

/** A run's level by its own GPS: its line's ratio at its mean speed. */
const levelOf = (r: PodRun): number => ratioAt(r.own!, r.speed);

/**
 * The calibration periods of a pod with a watch: the start time of each (the first: ''). A run judged by its GPS starts
 * one when it and the next such run both lie more than CALIBRATION_STEP off the level of the period's runs before it
 * (the weighted median of the last MODEL_RUNS), on the same side; the last run starts one alone. One run off the level
 * with the next back on it is an odd run, kept in its period.
 */
export function calibrationPeriods(group: PodRun[]): string[] {
  const gps = group.filter((r) => r.own && r.stretches >= GPS_STRETCHES).sort((x, y) => x.startTime.localeCompare(y.startTime));
  const starts = [''];
  let period: PodRun[] = [];
  for (let i = 0; i < gps.length; i++) {
    const r = gps[i];
    if (period.length) {
      const level = weightedMedian(period.slice(-MODEL_RUNS).map((p) => ({ value: levelOf(p), weight: p.stretches })))!;
      const off = levelOf(r) - level;
      const next = gps[i + 1];
      const confirmed = !next || (Math.abs(levelOf(next) - level) > CALIBRATION_STEP && Math.sign(levelOf(next) - level) === Math.sign(off));
      if (Math.abs(off) > CALIBRATION_STEP && confirmed) { starts.push(r.startTime); period = []; }
    }
    period.push(r);
  }
  return starts;
}

/** The start of the calibration period a run falls in. */
const periodOf = (starts: string[], startTime: string): string => starts.filter((s) => s <= startTime).pop() ?? '';

/** The ratio of a line at a speed, the speed held within the line's speeds, the ratio within RATIO_LIMITS. */
export function ratioAt(line: PodLine, v: number): number {
  const held = Math.min(Math.max(v, line.vMin), line.vMax);
  return Math.min(Math.max(line.a + line.b * (held - SPEED_REF), RATIO_LIMITS[0]), RATIO_LIMITS[1]);
}

/**
 * A run's pod as judged. No pod (by the gear): the watch's own speed. A pod by its date, the run's distance on the GPS
 * line as only the GPS's is: the GPS's speed, the pod worn for its power (a pod set on the run is taken at its word).
 * Otherwise its own line drawn toward the model of the pod's runs with the same watch, in proportion to its stretches (the level with the weight of PRIOR_LEVEL stretches, the slope of
 * PRIOR_SLOPE): by the GPS with at least GPS_STRETCHES, else by the model; with neither, none. `group` holds the runs
 * of the same pod and watch the slope is drawn toward, `levels` those the level is (judgeAll gives them: of the same
 * shoes and calibration period).
 */
export function judge(run: PodRun, of: PodOfRun, group: PodRun[] = [], levels: PodRun[] = group): PodJudgement {
  if (!of.pod) return { basis: 'watch', podId: null, line: null, error: null };
  const podId = of.pod.id;
  if (run.gpsSpeed && !of.overridden) return { basis: 'gpsSpeed', podId, line: null, error: null };
  return byGps(run, podId, group, levels);
}

/**
 * A run's pod judged by the GPS of its own stretches drawn toward the model of the group, or by the model alone. The
 * levels are drawn together at the run's mean speed, where its own stretches lie, so a slope of its own fitted on a few
 * stretches far from SPEED_REF does not move them; the line goes through there with the slopes drawn together.
 */
function byGps(run: PodRun, podId: string, group: PodRun[], levels: PodRun[] = group): PodJudgement {
  const model = modelLine(run, group, levels);
  const own = run.own;
  const n = run.stretches;
  let line: PodLine | null;
  if (own && model) {
    const nb = run.ownSlope ? n : 0;
    const b = (nb * own.b + PRIOR_SLOPE * model.b) / (nb + PRIOR_SLOPE);
    const v = run.speed;
    const at = (l: PodLine) => l.a + l.b * (v - SPEED_REF);
    const level = (n * at(own) + PRIOR_LEVEL * at(model)) / (n + PRIOR_LEVEL);
    line = { a: level - b * (v - SPEED_REF), b, vMin: Math.min(own.vMin, model.vMin), vMax: Math.max(own.vMax, model.vMax) };
  } else line = own && n >= GPS_STRETCHES ? own : model ?? own;
  const basis = !line ? 'none' : n >= GPS_STRETCHES ? 'gps' : 'model';
  return { basis, podId, line, model, error: line ? ratioAt(line, run.speed) - 1 : null };
}

/** The group of a run for the model: its pod and its watch (a watch keeps its own calibration of a pod), its shoes (a pod's error goes with the shoes). */
const groupOf = (podId: string, device: string, of: Pick<PodOfRun, 'shoesId'> = {}) => [podId, device, of.shoesId ?? ''].join('|');

/** Every run judged, by id, its pod as `podOf` says (core/gear footPodOf). */
export function judgeAll(runs: PodRun[], podOf: (r: PodRun) => PodOfRun): Map<string, PodJudgement> {
  const of = new Map(runs.map((r) => [r.id, podOf(r)]));
  // The runs each pod and watch is judged by: those of the pod, not of the GPS's speed.
  // The slope from every run of the pod and watch (shoes and factors scale the error, not how it goes with the speed).
  const groups = new Map<string, PodRun[]>();
  const slopes = new Map<string, PodRun[]>();
  for (const r of runs) {
    const o = of.get(r.id)!;
    if (!o.pod || (r.gpsSpeed && !o.overridden)) continue;
    const k = groupOf(o.pod.id, r.device, o);
    groups.set(k, [...(groups.get(k) ?? []), r]);
    const w = groupOf(o.pod.id, r.device);
    slopes.set(w, [...(slopes.get(w) ?? []), r]);
  }
  // Each group's calibration periods: a run's level is drawn toward the runs of its period only.
  const periods = new Map([...groups].map(([k, g]) => [k, calibrationPeriods(g)]));
  return new Map(runs.map((r) => {
    const o = of.get(r.id)!;
    if (!o.pod) return [r.id, judge(r, o)];
    const k = groupOf(o.pod.id, r.device, o);
    const group = groups.get(k) ?? [];
    const starts = periods.get(k) ?? [''];
    const mine = periodOf(starts, r.startTime);
    const g: PodGroup = { device: r.device, shoesId: o.shoesId ?? null, period: mine };
    return [r.id, { ...judge(r, o, slopes.get(groupOf(o.pod.id, r.device)) ?? [], group.filter((x) => periodOf(starts, x.startTime) === mine)), group: g }];
  }));
}

/** Each pod with each watch in sum: its runs' median error, how many judged by the GPS, by the model, of the GPS's speed. */
export function podSummary(runs: PodRun[], judged: Map<string, PodJudgement>): { podId: string; device: string; runs: number; gps: number; model: number; gpsSpeed: number; error: number | null }[] {
  const keys = [...new Set(runs.flatMap((r) => { const j = judged.get(r.id)!; return j.podId ? [`${j.podId}|${r.device}`] : []; }))].sort();
  return keys.map((k) => {
    const [podId, device] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
    const mine = runs.filter((r) => r.device === device && judged.get(r.id)!.podId === podId).map((r) => judged.get(r.id)!);
    const count = (b: PodBasis) => mine.filter((j) => j.basis === b).length;
    return {
      podId, device, runs: mine.length, gps: count('gps'), model: count('model'), gpsSpeed: count('gpsSpeed'),
      error: median(mine.flatMap((j) => ((j.basis === 'gps' || j.basis === 'model') && j.error !== null ? [j.error] : []))),
    };
  });
}

/** The runs a summary of the pod's shoes takes its error now from: the last of the group's last period. */
const SHOE_RUNS = 10;

/** A pod with a watch in a pair of shoes, in sum. */
export interface ShoeSummary {
  device: string;
  shoesId: string | null;
  runs: number;
  /** the pod's error now: the median of the last SHOE_RUNS runs judged by the GPS or the model in the group's last period */
  error: number | null;
  /**
   * how much to change the factor set in the watch for the distance to be the GPS's, a share: 1 / (1 + error) − 1 (the
   * distance is the pod's × factor / 100: a pod too short wants a higher factor, here more than 104);
   * null with no error
   */
  change: number | null;
  /** the last run, ISO */
  last: string;
}

/** Each pair of shoes of a pod with each watch, in sum (from the runs' judgements as kept: PodRun.judged), the last run's first. */
export function shoeSummary(runs: PodRun[], podId: string): ShoeSummary[] {
  const mine = runs.filter((r) => r.judged?.podId === podId && r.judged.group).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const keys = new Map<string, PodRun[]>();
  for (const r of mine) {
    const g = r.judged!.group!;
    const k = [g.device, g.shoesId ?? ''].join('|');
    keys.set(k, [...(keys.get(k) ?? []), r]);
  }
  return [...keys.values()].map((rs) => {
    const g = rs[rs.length - 1].judged!.group!;
    const now = rs.filter((r) => r.judged!.group!.period === g.period && (r.judged!.basis === 'gps' || r.judged!.basis === 'model'));
    const error = median(now.slice(-SHOE_RUNS).flatMap((r) => (r.judged!.error === null ? [] : [r.judged!.error])));
    return {
      device: g.device, shoesId: g.shoesId, runs: rs.length, error,
      change: error === null ? null : 1 / (1 + error) - 1,
      last: rs[rs.length - 1].startTime,
    };
  }).sort((a, b) => b.last.localeCompare(a.last));
}

/** The first and last day of the runs holding a Stryd's metrics: the dates offered when a pod is added to the gear. */
export function strydDays(runs: PodRun[]): { from: string; to: string } | null {
  const days = runs.filter((r) => r.stryd).map((r) => r.startTime).sort();
  return days.length ? { from: days[0], to: days[days.length - 1] } : null;
}

/**
 * Whether a run's file must be written again: the correction it holds is not the one it is judged to take (another pod,
 * basis, none at all, or an error more than REWRITE_ERROR away: the model moves a little with each run added, and every
 * run judged by it was otherwise rewritten at each import).
 */
export function needsRewrite(applied: PodApplied | undefined, want: PodApplied | null): boolean {
  if (!applied || !want) return !!applied !== !!want;
  return applied.podId !== want.podId || applied.basis !== want.basis || Math.abs(applied.error - want.error) > REWRITE_ERROR;
}

/** The correction a judgement asks for; null: as recorded. */
export const correctionOf = (j: PodJudgement): PodApplied | null =>
  corrects(j) ? { podId: j.podId, basis: j.basis as PodApplied['basis'], error: j.error, line: j.line } : null;
/** The change of a run's error that has its file written again, a share. */
const REWRITE_ERROR = 0.002;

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
  // The step length the watch takes from the pod's speed (the step length is corrected too: as the speed × 60 / cadence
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
