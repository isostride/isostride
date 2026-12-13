import { isPace, metricSeries, secondsPerKm, type RunFile } from '@isostride/core/kernel';
import { rollingMean } from '@isostride/core/stats';
import { efficiencyOf } from './types';

/** The metrics a run's chart can show: every one recorded, and the efficiency with a pace and a heart rate. */
export function chartKeysOf(run: RunFile): string[] {
  const keys = Object.keys(run.windows.values);
  // i18n-ignore: a metric's key
  return run.windows.values.speed && run.windows.values.heartRate && !keys.includes('efficiency') ? [...keys, 'efficiency'] : keys;
}

/**
 * Efficiency for drawing: the means of speed and of heart rate over a minute around each window
 * (stops left out), then their ratio, metres per beat. Heart rate follows the pace with a lag,
 * so the ratio of single 10 s windows jumps at every change of pace; over a minute it does not.
 */
export function efficiencySeries(speed: (number | null)[], heartRate: (number | null)[], stopped: boolean[]): (number | null)[] {
  const mean = (v: (number | null)[], i: number) => {
    const xs: number[] = [];
    for (let k = Math.max(0, i - 3); k <= Math.min(v.length - 1, i + 3); k++) { const x = v[k]; if (x !== null && !stopped[k]) xs.push(x); }
    return xs.length >= 3 ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  return speed.map((_, i) => efficiencyOf(mean(speed, i), mean(heartRate, i)));
}

/**
 * A metric for drawing: nothing at a stop or the windows on either side of it (slowing down,
 * speeding up), then the median of each window and its neighbours, so one odd window does not spike.
 * The first and the last window alone are no stop to the window beside them: the recording starts or
 * ends in them, mostly a second or two without a value (the runner saw the
 * pace missing at a run's end where COROS shows it: the last 10 s of a run went missing with them).
 */
export function forDrawing(v: (number | null)[], stopped: boolean[]): (number | null)[] {
  const last = v.length - 1;
  const near = (i: number) => stopped[i] || (i - 1 > 0 && stopped[i - 1]) || (i + 1 < last && stopped[i + 1]);
  const kept = v.map((x, i) => (near(i) ? null : x));
  return kept.map((x, i) => {
    if (x === null) return null;
    const n = [kept[i - 1], x, kept[i + 1]].filter((y): y is number => y !== null && y !== undefined).sort((a, b) => a - b);
    return n[Math.floor(n.length / 2)];
  });
}

/** Each metric of a run as drawn: pace in s/km, nothing at the stops, one odd window smoothed. */
export function windowSeriesOf(run: RunFile): Record<string, (number | null)[]> {
  const w = run.windows;
  // The line breaks where the runner stood: a stop is no value of pace, cadence or heart rate.
  // Pace is drawn in s/km (its ticks are round in pace, not in m/s).
  const asPace = (v: (number | null)[]) => v.map((s) => secondsPerKm(s));
  return Object.fromEntries(chartKeysOf(run).map((k) => {
    const raw = k === 'efficiency' ? efficiencySeries(metricSeries(w, 'speed'), metricSeries(w, 'heartRate'), w.flags.stopped) : metricSeries(w, k);
    return [k, forDrawing(isPace(k, run.metrics) ? asPace(raw) : raw, w.flags.stopped)];
  }));
}

/** Below this speed, m/s, a second counts as standing (as a window does in core/prepare: 0.5 m/s ≈ 33 min/km). */
const STANDING_SPEED = 0.5;
/** A pause longer than this, s, without samples breaks the line (core/prepare's MAX_SAMPLE_COVER). */
const PAUSE = 10;
/** The seconds left out before and after standing or a pause: slowing down and speeding up. */
const STOP_MARGIN = 5;

/**
 * Each metric of a run second by second, as the file records it, for the run chart (COROS shows a
 * metric every second, so the chart does too, not every 10 s):
 * pace in s/km; nothing while standing (speed under 0.5 m/s) or in a pause without samples, nor
 * within 5 s of either; a second without a value (the watch finding its signal, its last record) is
 * no stop and leaves the seconds beside it drawn. A pause gets a point of no value, so the line breaks
 * there. Efficiency is the ratio of the minute's means of speed and heart rate around each second.
 */
export function secondsOf(run: RunFile): { x: number[]; series: Record<string, (number | null)[]> } {
  const { t } = run.samples;
  const speed = run.samples.values.speed;
  const x: number[] = [];
  /** the sample of each point, -1 for the break inside a pause */
  const src: number[] = [];
  /** the times of standing or of the edges of a pause */
  const still: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (i > 0 && t[i] - t[i - 1] > PAUSE) {
      x.push(t[i - 1] + 1);
      src.push(-1);
      still.push(t[i - 1] + 1, t[i] - 1);
    }
    x.push(t[i]);
    src.push(i);
    const v = speed?.[i] ?? null;
    if (v !== null && v < STANDING_SPEED) still.push(t[i]);
  }
  still.sort((a, b) => a - b);
  const hidden: boolean[] = new Array(x.length).fill(false);
  for (let i = 0, k = 0; i < x.length; i++) {
    while (k < still.length && still[k] < x[i] - STOP_MARGIN) k++;
    hidden[i] = src[i] < 0 || (k < still.length && still[k] <= x[i] + STOP_MARGIN);
  }
  const raw = (key: string) => {
    const v = run.samples.values[key];
    return src.map((j, i) => (hidden[i] || j < 0 || !v ? null : v[j] ?? null));
  };
  return {
    x,
    series: Object.fromEntries(chartKeysOf(run).map((k) => {
      if (k === 'efficiency') {
        const sp = rollingMean(x, raw('speed'), 60);
        const hr = rollingMean(x, raw('heartRate'), 60);
        return [k, sp.map((v, i) => efficiencyOf(v, hr[i]))];
      }
      const v = raw(k);
      return [k, isPace(k, run.metrics) ? v.map((s) => secondsPerKm(s)) : v];
    })),
  };
}

/** The seconds a selection by values keeps: every metric ranged within its range there (none set: null). */
export function secondsInRanges(series: Record<string, (number | null)[]>, n: number, ranges: Record<string, { min: number | null; max: number | null }[]>): boolean[] | null {
  const set = Object.entries(ranges).filter(([, list]) => list.length > 0);
  if (!set.length) return null;
  const within = (v: number, list: { min: number | null; max: number | null }[]) => list.some((r) => (r.min === null || v >= r.min) && (r.max === null || v <= r.max));
  return Array.from({ length: n }, (_, i) => set.every(([k, list]) => { const v = series[k]?.[i] ?? null; return v !== null && within(v, list); }));
}

/**
 * The statistics of a range with their lowest and highest values taken second by second (the
 * extremes of a selection come from the seconds), where the chart has the metric; the mean as given.
 */
export function withSecondExtremes<S extends { min: number; max: number; minAt: number; maxAt: number }>(metrics: Partial<Record<string, S>>, x: number[], series: Record<string, (number | null)[]>, from: number, to: number, keep: boolean[] | null = null): Partial<Record<string, S>> {
  const out: Partial<Record<string, S>> = { ...metrics };
  for (const [key, stat] of Object.entries(metrics)) {
    const y = series[key];
    if (!stat || !y) continue;
    let lo = -1;
    let hi = -1;
    for (let i = 0; i < x.length; i++) {
      const v = y[i];
      if (v === null || x[i] < from || x[i] >= to || (keep && !keep[i])) continue;
      if (lo < 0 || v < y[lo]!) lo = i;
      if (hi < 0 || v > y[hi]!) hi = i;
    }
    if (lo >= 0) out[key] = { ...stat, min: y[lo]!, max: y[hi]!, minAt: x[lo], maxAt: x[hi] };
  }
  return out;
}
