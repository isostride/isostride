import { MAX_SAMPLE_COVER, isPace, isVideoMetric, secondsPerKm, type RunFile, type Series } from '@isostride/core/kernel';
import { blockMetricsOf, efficiencyOf } from './types';

/** A metric of a stretch: any of a block's, and the elevation. */
export type RangeMetric = string;

/** The metrics of a stretch of a run: those of its blocks, and the elevation. */
export function rangeMetricsOf(run: RunFile): RangeMetric[] {
  const own = blockMetricsOf(Object.keys(run.windows.values));
  // i18n-ignore: a metric's key
  return run.windows.values.altitude ? [...own, 'altitude'] : own;
}

/** The most a watch's speed field is levelled to its distance: further off, something else is wrong (a pause, a gap). */
export const SPEED_LEVEL_LIMIT = 0.05;

/**
 * How much a stretch's speed field is to be scaled to run the distance the watch gives it: that distance over the speed
 * integrated second by second over [from, to) (each sample up to MAX_SAMPLE_COVER); 1 with no speed or a level further off than
 * SPEED_LEVEL_LIMIT.
 */
function levelOf(run: RunFile, from: number, to: number, distance: number): number {
  const { t } = run.samples;
  const speed = run.samples.values.speed;
  if (!speed || !(distance > 0)) return 1;
  let integrated = 0;
  for (let k = 0; k < t.length && t[k] < to; k++) {
    if (t[k] < from) continue;
    const dt = Math.min(k + 1 < t.length ? t[k + 1] - t[k] : 1, MAX_SAMPLE_COVER, to - t[k]);
    integrated += Math.max(0, speed[k] ?? 0) * Math.max(0, dt);
  }
  if (!(integrated > 0)) return 1;
  const level = distance / integrated;
  return Math.abs(level - 1) <= SPEED_LEVEL_LIMIT ? level : 1;
}

/** How much a run's speed field is to be scaled to run its own distance, the whole run's (levelOf). */
export const speedLevel = (run: RunFile): number => levelOf(run, -Infinity, Infinity, run.distance);

/**
 * A run with its paces (speed, effort pace) levelled to its distance, for the Run screen (the whole chart lay above the mean
 * line: a COROS PACE 4's speed field ran 0.7–1.4 % over its distance on every lap, so the pace line lay above the mean
 * pace, the distance over the time, the whole way): each lap to its own distance as the watch gives it, the time no lap covers to
 * the whole run's, so that the line, its min and max and the mean tell one pace. The run as it is when nothing is to be scaled.
 */
export function levelledRun(run: RunFile): RunFile {
  const whole = speedLevel(run);
  const laps = run.laps.filter((l) => l.end > l.start).map((l) => ({ from: l.start, to: l.end, level: l.distance > 0 ? levelOf(run, l.start, l.end, l.distance) : whole }));
  const at = (time: number) => laps.find((l) => time >= l.from && time < l.to)?.level ?? whole;
  if (whole === 1 && laps.every((l) => l.level === 1)) return run;
  const scale = (values: Partial<Record<string, Series>>, timeOf: (i: number) => number) => Object.fromEntries(Object.entries(values).map(([m, v]) => [m, isPace(m) && v ? v.map((x, i) => (x === null ? null : x * at(timeOf(i)))) : v]));
  return {
    ...run,
    samples: { ...run.samples, values: scale(run.samples.values, (i) => run.samples.t[i]) as RunFile['samples']['values'] },
    windows: { ...run.windows, values: scale(run.windows.values, (i) => run.windows.start[i] + WINDOW / 2) as RunFile['windows']['values'] },
  };
}

/** Min, avg and max of a metric over a stretch of a run, where its min and max occur, and its trend. */
export interface RangeStat {
  min: number;
  avg: number;
  max: number;
  /** s, the centre of the window of the min and of the max */
  minAt: number;
  maxAt: number;
  /** the least-squares change per 10 minutes over the stretch (pace in s/km); null under 1 minute */
  trend: number | null;
  /** the mean of the stretch's end (endOf): its last 30 s of movement, the second half of a shorter one; null with no value there */
  end: number | null;
}

/** The statistics of a stretch of a run: its length, its distance and each metric's min, avg and max. */
export interface RangeStats {
  from: number;
  to: number;
  /** s, the length of the stretch */
  seconds: number;
  /** s, the time of its 10 s windows with movement */
  moving: number;
  /** m, the climbs and the descents of its 10 s windows' elevation, each step counted */
  ascent: number | null;
  descent: number | null;
  /** m, from the cumulative distance of the samples; null with no distance */
  distance: number | null;
  /** the metrics with a value in the stretch */
  metrics: Partial<Record<RangeMetric, RangeStat>>;
  /**
   * the decoupling of pace from heart rate (Pa:HR), %: the efficiency (speed per heartbeat) of the
   * stretch's first half against its second; positive when the heart rate drifted up against the pace
   */
  decoupling: number | null;
  /**
   * how much the pace changed over the stretch: its speed's standard deviation over its mean, of the windows with movement;
   * above UNEVEN_PACE the halves of the decoupling compare unlike efforts (intervals, a warm-up and a tempo)
   */
  paceVariation: number | null;
}

/**
 * The pace's variation over which a stretch is uneven and its HR drift says little (the variant the runner chose: the drift greyed
 * out with why): the demo's easy runs vary about 3 % (up to 18 % with strides), long runs up to 13 %, tempo runs with their
 * warm-up 14–22 %, races 17–28 %, intervals 24–34 %.
 */
export const UNEVEN_PACE = 0.15;

const WINDOW = 10;
/** The least stretch with a trend, s. */
const TREND_MIN = 60;
/** The end of a stretch, s of movement (in intervals the heart rate of the last 30 s matters, not the mean). */
export const END_SECONDS = 30;
/** A sample slower than this, m/s, is a stop, as a window is (core/prepare STOPPED_SPEED). */
const STOPPED_SPEED = 0.5;
/** A gap between samples counts as movement up to this, s: longer, the watch was paused. */
const SAMPLE_GAP = 5;
/** The heart rate's drop after an effort, over this many seconds of the rest after it (HR recovery). */
export const RECOVERY_SECONDS = 60;
/** The heart rate at a moment: the mean of the samples over this many seconds. */
const HR_AT = 5;

/** A metric's value in a 10 s window as the chart shows it: pace in s/km, efficiency per window. */
function windowValue(run: RunFile, m: RangeMetric, i: number): number | null {
  const w = run.windows;
  if (m === 'efficiency') return efficiencyOf((w.values.speed?.[i] ?? null), (w.values.heartRate?.[i] ?? null));
  if (isPace(m)) return secondsPerKm(w.values[m]?.[i] ?? null);
  return w.values[m]?.[i] ?? null;
}

/**
 * The ranges of values a selection keeps, by metric, in the units the chart shows (pace in s/km): a bound left out or null
 * is none (on every chart a horizontal line moved up or down trims the selection on the y axis, not the x: a filter
 * of values, on every metric at once).
 */
export interface ValueRange { min: number | null; max: number | null }
/**
 * Each metric's values kept: one range or several (zones picked one by one: a click selects, the next
 * click clears, so several can be selected), in order, apart from one another.
 */
export type ValueRanges = Record<string, ValueRange[]>;

/** Whether some range sets a bound at all. */
export const hasRanges = (r: ValueRanges | null | undefined): r is ValueRanges => !!r && Object.values(r).some((list) => list.some((x) => x.min !== null || x.max !== null));

/** Whether a value lies in one of the ranges. */
export const inRanges = (v: number, list: ValueRange[]): boolean => list.some((r) => (r.min === null || v >= r.min) && (r.max === null || v <= r.max));

const lo = (r: ValueRange) => r.min ?? -Infinity;
const hi = (r: ValueRange) => r.max ?? Infinity;
const back = (a: number, b: number): ValueRange => ({ min: a === -Infinity ? null : a, max: b === Infinity ? null : b });

/** The ranges with one more: in order, those that touch or overlap joined into one. */
export function addRange(list: ValueRange[], r: ValueRange): ValueRange[] {
  const all = [...list, r].map((x) => [lo(x), hi(x)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of all) { const last = out[out.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out.map(([a, b]) => back(a, b));
}

/** The ranges with a range taken out of them (a range left of no width dropped). */
export function removeRange(list: ValueRange[], r: ValueRange): ValueRange[] {
  const [a, b] = [lo(r), hi(r)];
  return list.flatMap((x) => {
    const [c, d] = [lo(x), hi(x)];
    if (d <= a || c >= b) return [x];
    return [...(c < a ? [back(c, a)] : []), ...(d > b ? [back(b, d)] : [])];
  });
}

/** Whether a range lies whole within the ranges. */
export const coversRange = (list: ValueRange[], r: ValueRange): boolean => list.some((x) => lo(x) <= lo(r) && hi(x) >= hi(r));

/**
 * The 10 s windows a selection by values keeps: those with movement whose every metric ranged lies within its range (all of
 * them at once); a window without a value of a metric ranged is left out. Null with no range set: every window counts.
 */
export function windowsInRanges(run: RunFile, ranges: ValueRanges | null | undefined): boolean[] | null {
  if (!hasRanges(ranges)) return null;
  const set = Object.entries(ranges).filter(([, list]) => list.length > 0);
  return run.windows.start.map((_, i) => !run.windows.flags.stopped[i] && set.every(([m, list]) => {
    const v = windowValue(run, m, i);
    return v !== null && inRanges(v, list);
  }));
}

/** The stretches the windows kept make, [from, to) s, the windows next to one another joined. */
export function keptStretches(run: RunFile, keep: boolean[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  run.windows.start.forEach((s, i) => {
    if (!keep[i]) return;
    const last = out[out.length - 1];
    if (last && Math.abs(last.to - s) < 0.5) last.to = s + WINDOW; else out.push({ from: s, to: s + WINDOW });
  });
  return out;
}

/** The windows with movement whose centre lies in [from, to), those kept only when given: their centres and the metric's values. */
function windowValues(run: RunFile, m: RangeMetric, from: number, to: number, keep: boolean[] | null = null): { t: number[]; v: number[] } {
  const w = run.windows;
  const t: number[] = [];
  const v: number[] = [];
  for (let i = 0; i < w.start.length; i++) {
    const c = w.start[i] + WINDOW / 2;
    if (c < from || c >= to || w.flags.stopped[i] || (keep && !keep[i])) continue;
    const x = windowValue(run, m, i);
    if (x !== null) { t.push(c); v.push(x); }
  }
  return { t, v };
}

/**
 * As windowValues, of a video's metric, from the samples with movement in [from, to): it fills only some seconds of a window, so
 * how many (n) counts in the average, or the run's screen and Comparisons (core/compare runMean) gave two averages of one run.
 */
function videoValues(run: RunFile, m: RangeMetric, from: number, to: number, keep: boolean[] | null = null): { t: number[]; v: number[]; n: number[] } {
  const { t, values } = run.samples;
  const sums = new Map<number, { sum: number; n: number }>();
  for (let i = 0; i < t.length; i++) {
    const x = values[m]?.[i] ?? null;
    const k = Math.floor(t[i] / WINDOW);
    if (x === null || t[i] < from || t[i] >= to || (values.speed?.[i] ?? STOPPED_SPEED) < STOPPED_SPEED || (keep && !keep[k])) continue;
    const at = sums.get(k) ?? { sum: 0, n: 0 };
    sums.set(k, { sum: at.sum + x, n: at.n + 1 });
  }
  const of = [...sums];
  return { t: of.map(([k]) => (k + 0.5) * WINDOW), v: of.map(([, x]) => x.sum / x.n), n: of.map(([, x]) => x.n) };
}

/** The least-squares slope of v against t, per 10 minutes; null when the times span under a minute. */
export function trendPer10Min(t: number[], v: number[]): number | null {
  const n = t.length;
  if (n < 2 || t[n - 1] - t[0] < TREND_MIN) return null;
  const mt = t.reduce((a, b) => a + b, 0) / n;
  const mv = v.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (t[i] - mt) * (v[i] - mv); sxx += (t[i] - mt) ** 2; }
  return sxx ? (sxy / sxx) * 600 : null;
}

/**
 * Pa:HR decoupling over [from, to), %: the mean speed per mean heart rate of the
 * windows with movement of the first half against the second; null with fewer than 3 windows in a half.
 */
export function decouplingOf(run: RunFile, from: number, to: number, keep: boolean[] | null = null): number | null {
  const w = run.windows;
  const mid = (from + to) / 2;
  const halves = [{ s: 0, h: 0, n: 0 }, { s: 0, h: 0, n: 0 }];
  for (let i = 0; i < w.start.length; i++) {
    const c = w.start[i] + WINDOW / 2;
    const sp = (w.values.speed?.[i] ?? null);
    const hr = (w.values.heartRate?.[i] ?? null);
    if (c < from || c >= to || w.flags.stopped[i] || (keep && !keep[i]) || sp === null || sp <= 0 || hr === null || hr <= 0) continue;
    const half = halves[c < mid ? 0 : 1];
    half.s += sp; half.h += hr; half.n++;
  }
  if (halves.some((x) => x.n < 3)) return null;
  const [a, b] = halves.map((x) => x.s / x.n / (x.h / x.n));
  return ((a - b) / a) * 100;
}

/** The pace's variation over [from, to): the speed's standard deviation over its mean, of the windows with movement; null under 3. */
export function paceVariationOf(run: RunFile, from: number, to: number, keep: boolean[] | null = null): number | null {
  const w = run.windows;
  const sp: number[] = [];
  for (let i = 0; i < w.start.length; i++) {
    const c = w.start[i] + WINDOW / 2;
    const v = w.values.speed?.[i] ?? null;
    if (c >= from && c < to && !w.flags.stopped[i] && (!keep || keep[i]) && v !== null && v > 0) sp.push(v);
  }
  if (sp.length < 3) return null;
  const mean = sp.reduce((a, b) => a + b, 0) / sp.length;
  return Math.sqrt(sp.reduce((a, b) => a + (b - mean) ** 2, 0) / sp.length) / mean;
}

/**
 * The seconds of movement in [from, to) from the samples, second by second, as the distance is taken (the selection's mean pace
 * was computed wrong: the 10 s windows whose centre lay in a selection of 1:12 made 1:20 of movement, and its 330 m read
 * 4:04 /km where the chart showed 3:36–3:40); a sample slower than a walk is a stop, a gap over SAMPLE_GAP a pause. Null with no samples.
 */
function movingSeconds(run: RunFile, from: number, to: number): number | null {
  const { t } = run.samples;
  const speed = run.samples.values.speed;
  let total = 0;
  let any = false;
  for (let k = 0; k < t.length; k++) {
    if (t[k] >= to) break;
    const next = k + 1 < t.length ? t[k + 1] : t[k] + 1;
    const a = Math.max(t[k], from);
    const b = Math.min(next, to, t[k] + SAMPLE_GAP);
    if (b <= a) continue;
    any = true;
    if (speed && (speed[k] ?? 0) < STOPPED_SPEED) continue;
    total += b - a;
  }
  return any ? total : null;
}

/** The cumulative distance at a time: that of the last sample by then, the run's distance past its last sample. */
function distanceAt(run: RunFile, at: number): number | null {
  const { t, distance } = run.samples;
  if (t.length && at > t[t.length - 1]) return run.distance;
  let v: number | null = null;
  for (let i = 0; i < t.length && t[i] <= at; i++) if (distance[i] !== null) v = distance[i];
  return v;
}

/**
 * A metric's mean over the end of [from, to): its last 30 s of movement, or the second half of a stretch of under a minute (a 200 m
 * rep), so that it is not the mean of the whole; from the samples second by second, so that the end is the lap's own, not that of
 * a 10 s window; stops and moments the ranges of values leave out not counted. Pace in s/km from the mean speed. Null with none.
 */
export function endOf(run: RunFile, m: RangeMetric, from: number, to: number, keep: boolean[] | null = null): number | null {
  const s = run.samples;
  const speed = s.values.speed;
  const at = (k: number): number | null => {
    if (m === 'efficiency') return efficiencyOf(speed?.[k] ?? null, s.values.heartRate?.[k] ?? null);
    return s.values[m]?.[k] ?? null;
  };
  // The samples with movement, with the seconds each stands for.
  const moving: { k: number; dt: number }[] = [];
  for (let k = 0; k < s.t.length; k++) {
    const t = s.t[k];
    if (t < from || t >= to) continue;
    if (speed && (speed[k] ?? 0) < STOPPED_SPEED) continue;
    if (keep && !keep[Math.floor(t / WINDOW)]) continue;
    const next = k + 1 < s.t.length ? s.t[k + 1] : t + 1;
    moving.push({ k, dt: Math.max(0, Math.min(next, to, t + SAMPLE_GAP) - t) });
  }
  const total = moving.reduce((a, x) => a + x.dt, 0);
  const span = total < 2 * END_SECONDS ? total / 2 : END_SECONDS;
  let got = 0;
  let sum = 0;
  let weight = 0;
  for (let j = moving.length - 1; j >= 0 && got < span; j--) {
    const { k, dt } = moving[j];
    const w = Math.min(dt, span - got);
    got += dt;
    const v = at(k);
    if (v === null || w <= 0) continue;
    sum += v * w;
    weight += w;
  }
  if (!weight) return null;
  const mean = sum / weight;
  return isPace(m) ? secondsPerKm(mean) : mean;
}

/**
 * How far the heart rate fell over the first minute of the rest after an effort ending at `end`, bpm (HR recovery, added beside
 * the end): its mean over the 5 s before the end less that over the 5 s at a minute after; null when the rest lasts under a
 * minute (`restEnd`) or the heart rate is missing there.
 */
export function hrRecovery(run: RunFile, end: number, restEnd: number): number | null {
  if (restEnd - end < RECOVERY_SECONDS) return null;
  const s = run.samples;
  const hr = s.values.heartRate;
  if (!hr) return null;
  const mean = (a: number, b: number) => {
    let sum = 0;
    let n = 0;
    for (let k = 0; k < s.t.length; k++) if (s.t[k] >= a && s.t[k] < b && hr[k] !== null) { sum += hr[k]!; n++; }
    return n ? sum / n : null;
  };
  const before = mean(end - HR_AT, end);
  const after = mean(end + RECOVERY_SECONDS - HR_AT, end + RECOVERY_SECONDS);
  return before === null || after === null ? null : before - after;
}

/** When the last record of a run was made, s. */
const lastRecord = (run: RunFile): number => run.samples.t.at(-1) ?? 0;
/** The end of a lap in what was recorded: a watch paused before the run was saved ends its last lap after the last record. */
export const lapEnd = (run: RunFile, lap: { end: number }): number => (lastRecord(run) > 0 ? Math.min(lap.end, lastRecord(run)) : lap.end);
/** The lap a stretch is, whole (told to the tenth of a second a link keeps); -1 when it is none. */
export function lapAt(run: RunFile, from: number, to: number): number {
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.05;
  return run.laps.findIndex((l) => near(l.start, from) && (near(l.end, to) || near(lapEnd(run, l), to)));
}

/**
 * The statistics of [from, to) s of a run, for the Run screen's selection (a selection
 * shows its metrics' min, max and avg): each metric over the 10 s
 * windows with movement whose centre lies in the stretch, as the statistic of a block is taken;
 * pace in s/km, its min the fastest window, its avg the windows' mean speed, the line's mean, so that it lies between them
 * (a whole lap and the whole run their distance over their time, as the watch gives them), not the mean of the paces.
 */
export function rangeStats(run: RunFile, from: number, to: number, keep: boolean[] | null = null): RangeStats {
  const metrics: Partial<Record<RangeMetric, RangeStat>> = {};
  for (const m of rangeMetricsOf(run)) {
    const video = isVideoMetric(m) ? videoValues(run, m, from, to, keep) : null;
    const { t, v } = video ?? windowValues(run, m, from, to, keep);
    if (!v.length) continue;
    let lo = 0;
    let hi = 0;
    for (let i = 1; i < v.length; i++) { if (v[i] < v[lo]) lo = i; if (v[i] > v[hi]) hi = i; }
    const [min, max] = [v[lo], v[hi]];
    let avg: number | null;
    if (isPace(m)) {
      // The mean speed of the windows, as a pace.
      const w = run.windows;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < w.start.length; i++) {
        const c = w.start[i] + 5;
        const v = w.values[m]?.[i] ?? null;
        if (c >= from && c < to && !w.flags.stopped[i] && (!keep || keep[i]) && v !== null && v > 0) { sum += v; n++; }
      }
      avg = n ? 1000 / (sum / n) : null;
    } else if (video) avg = v.reduce((sum, x, i) => sum + x * video.n[i], 0) / video.n.reduce((x, y) => x + y, 0);
    else avg = v.reduce((x, y) => x + y, 0) / v.length;
    if (avg !== null) metrics[m] = { min, avg, max, minAt: t[lo], maxAt: t[hi], trend: trendPer10Min(t, v), end: endOf(run, m, from, to, keep) };
  }
  // A whole lap: its distance, moving time and pace as the watch gives them, as the list of laps shows them (the values
  // must be the same: the windows' mean speed, their 10 s edges off the lap's and their stops told otherwise, differed by
  // up to 4 s/km).
  const chosen = keep ? undefined : run.laps[lapAt(run, from, to)];
  const lap = chosen && chosen.distance > 0 && chosen.duration > 0 ? chosen : undefined;
  const a = distanceAt(run, from);
  const b = distanceAt(run, to);
  const w = run.windows;
  let moving = 0;
  let ascent = 0;
  let descent = 0;
  let last: number | null = null;
  /** with windows kept: their distance (speed × 10 s) and whether the window before was kept, for the climbs */
  let kept = 0;
  let prevKept = false;
  let anyAlt = false;
  for (let i = 0; i < w.start.length; i++) {
    const c = w.start[i] + WINDOW / 2;
    if (c < from || c >= to) continue;
    if (keep && !keep[i]) { prevKept = false; continue; }
    if (!w.flags.stopped[i]) moving += WINDOW;
    if (keep) kept += (w.values.speed?.[i] ?? 0) * WINDOW;
    const alt = (w.values.altitude?.[i] ?? null);
    if (alt === null) { prevKept = false; continue; }
    anyAlt = true;
    // By values, a climb only between windows next to one another, both kept.
    if (last !== null && (!keep || prevKept)) { if (alt > last) ascent += alt - last; else descent += last - alt; }
    last = alt;
    prevKept = true;
  }
  // By values, the time is that of the windows kept, all of them moving.
  const movingTime = lap ? lap.duration : keep ? moving : movingSeconds(run, from, to) ?? Math.min(moving, to - from);
  const distance = lap ? lap.distance : keep ? kept : a !== null && b !== null ? b - a : null;
  // The mean pace of a selection is the chart's: the mean speed of the windows the line is drawn from, so that it lies between
  // their min and max (the selection's mean taken from the chart, after the whole chart lay above the mean
  // line: the distance over the moving time read 3:56 against a line of 3:50–3:56). A whole lap and the whole run as the
  // watch gives them, as the list of laps shows them (a mean pace of 3:52 had read 3:55 in the statistics).
  const whole = !keep && from <= 0 && to >= (run.samples.t[run.samples.t.length - 1] ?? 0) && run.distance > 0 && run.duration > 0;
  const meanSpeed = whole ? run.distance / run.duration : lap ? lap.distance / lap.duration : null;
  if (metrics.speed && meanSpeed !== null) metrics.speed = { ...metrics.speed, avg: secondsPerKm(meanSpeed)! };
  return {
    from, to, seconds: keep ? moving : to - from, moving: movingTime,
    distance,
    ascent: anyAlt ? ascent : null, descent: anyAlt ? descent : null,
    metrics, decoupling: decouplingOf(run, from, to, keep), paceVariation: paceVariationOf(run, from, to, keep),
  };
}

/**
 * The share of the moving time a metric spends in each of n zones over [from, to), from its 10 s
 * windows with movement (the selection widget had too little in it); `zoneOf` places a value
 * (pace in s/km) in its zone, 0 for Z1. Null when the metric has no value there.
 */
export function zoneShares(run: RunFile, metric: RangeMetric, n: number, zoneOf: (v: number) => number, from: number, to: number, keep: boolean[] | null = null): number[] | null {
  const { v } = windowValues(run, metric, from, to, keep);
  if (!v.length) return null;
  const counts = new Array(n).fill(0);
  for (const x of v) counts[Math.min(n - 1, Math.max(0, zoneOf(x)))]++;
  return counts.map((c) => c / v.length);
}
