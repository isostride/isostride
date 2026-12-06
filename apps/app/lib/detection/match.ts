import { dayOfTime, isPace, runningGap, secondsPerKm, type IndexedRun, type RunFile } from '@/lib/kernel';
import { TOTALS, efficiencyOf, predicates, type BlockMetric, type Conditions, type MeasureCondition, type Predicate, type RunFilter, type Stat } from '@/lib/blocks';

/**
 * Which runs and stretches a rule takes (the detection's, in the Processing Worker, and the editor's
 * count): a run by its period and the dimensions the rule checks (lib/blocks/dimensions), a segment
 * by its conditions on average and in its 10 s windows, and the keys the detection's cache keeps a
 * run by. Apart from the rule's shape, name and link (lib/blocks), which every screen naming a segment
 * loads: in the detection, which no screen imports, it stays out of their scripts (ADR "Built with React").
 */

/** True when a run's value meets a predicate; a run without the value does not. */
export function meets(v: string | number | null, p: Predicate): boolean {
  if ('in' in p) return v !== null && v !== '' && p.in.includes(String(v));
  if ('contains' in p) return typeof v === 'string' && v.toLowerCase().includes(p.contains.trim().toLowerCase());
  return typeof v === 'number' && (p.min === null || v >= p.min) && (p.max === null || v <= p.max);
}

/** A run as a rule reads it, for the detection's cache key: its value of each dimension the rule checks, in the registry's order. */
export function runKeyParts(f: RunFilter, r: IndexedRun): (string | number | null)[] {
  return predicates(f).map(([d]) => d.of(r));
}

/** The local calendar day of an ISO time (as lib/settings counts the days of the Log). */
export const localDay = dayOfTime;

const inRange = (v: number | null, min: number | null, max: number | null) => (min === null && max === null) || meets(v, { min, max });

/** True when a run is one the rule draws from: its period, every dimension the rule checks (lib/blocks/dimensions), its layout. */
export function matchesRunFilter(f: RunFilter, row: IndexedRun): boolean {
  const day = localDay(row.startTime);
  return (
    (f.dateFrom === null || day >= f.dateFrom) &&
    (f.dateTo === null || day <= f.dateTo) &&
    predicates(f).every(([d, p]) => meets(d.of(row), p)) &&
    // An identical layout has as many laps: the others' files need not be read.
    (!f.layout || f.layout.match === 'similar' || row.laps === f.layout.laps.length)
  );
}

/** What the on-average conditions are checked against: a segment's own figures. */
export interface Subject {
  /** m */
  distance: number;
  /** s */
  duration: number;
  /** s/km; null when nothing moved */
  pace: number | null;
  heartRate: number | null;
  /** the mean of each metric the conditions ask on average, over the moving part (a pace in s/km) */
  means?: Record<string, number | null>;
}

const bounded = (m: MeasureCondition) => m.min !== null || m.max !== null;
/** The measures a subject carries of its own: the pace and the heart rate on average, its distance and its duration. */
// i18n-ignore: the keys of the measures, not texts
const OWN: readonly string[] = ['speed', 'heartRate'];

/** The metrics the conditions ask on average, besides the pace and the heart rate (a subject's own): read as the means of a stretch. */
export const averaged = (c: Conditions): string[] => [...new Set(c.measures.filter((m) => m.on === 'avg' && !OWN.includes(m.metric) && !TOTALS.includes(m.metric)).map((m) => m.metric))];

/** The measures checked on another aggregation than the average (the median, minimum or maximum of the 10 s windows). */
export const otherwiseAggregated = (c: Conditions) => c.measures.filter((m) => (m.on === 'median' || m.on === 'min' || m.on === 'max') && bounded(m));

/** True when the stretch [from, to) s of a run meets the measures checked on their median, minimum or maximum. */
export function aggregatesHold(run: RunFile, c: Conditions, from: number, to: number): boolean {
  return otherwiseAggregated(c).every((m) => meets(windowStat(run, m.metric, m.on as Stat, from, to), { min: m.min, max: m.max }));
}

/** A whole run as the subject: its figures from the runs index. */
export function runSubject(row: IndexedRun): Subject {
  return { distance: row.distance, duration: row.duration, pace: row.avgSpeed > 0 ? 1000 / row.avgSpeed : null, heartRate: row.avgHeartRate };
}

/**
 * The stretch [from, to) s of a run as the subject: its distance, duration, pace over the moving time
 * (a wait at the lights left out, as the similar efforts read it) and mean heart rate.
 */
export function stretchSubject(run: RunFile, from: number, to: number, metrics: readonly string[] = []): Subject {
  const s = run.samples;
  const series = metrics.map((m) => s.values[m]);
  const msum = metrics.map(() => 0);
  const mn = metrics.map(() => 0);
  let first: number | null = null;
  let last = 0;
  let hr = 0;
  let n = 0;
  let moving = 0;
  let prev: number | null = null;
  const gap = runningGap(s.t);
  for (let k = 0; k < s.t.length; k++) {
    if (s.t[k] < from || s.t[k] >= to) continue;
    const d = s.distance[k];
    if (d !== null) { if (first === null) first = d; last = d; }
    const h = (s.values.heartRate?.[k] ?? null);
    if (h !== null) { hr += h; n++; }
    if ((s.values.speed?.[k] ?? 1) >= 0.5) series.forEach((v, j) => { const mv = v?.[k] ?? null; if (mv !== null) { msum[j] += mv; mn[j]++; } });
    // Moving: a gap the watch leaves while it records (runningGap) at 0.8 m/s or more (the moving time of a profile).
    const sp = (s.values.speed?.[k] ?? null);
    if (prev !== null) { const dt = s.t[k] - prev; if (dt > 0 && dt <= gap && (sp === null || sp >= 0.8)) moving += dt; }
    prev = s.t[k];
  }
  const distance = first === null ? 0 : last - first;
  const time = moving > 0 ? moving : to - from;
  const means = Object.fromEntries(metrics.map((m, j) => { const mean = mn[j] ? msum[j] / mn[j] : null; return [m, mean !== null && isPace(m) ? secondsPerKm(mean) : mean]; }));
  return { distance, duration: to - from, pace: distance > 0 ? time / (distance / 1000) : null, heartRate: n ? hr / n : null, ...(metrics.length ? { means } : {}) };
}

/** Lap i of a run as the subject: its own distance, timer time and pace, and its mean heart rate. */
export function lapSubject(run: RunFile, i: number, metrics: readonly string[] = []): Subject {
  const lap = run.laps[i];
  const within = stretchSubject(run, lap.start, lap.end, metrics);
  return { distance: lap.distance, duration: lap.duration, pace: lap.distance > 0 ? lap.duration / (lap.distance / 1000) : null, heartRate: within.heartRate, ...(within.means ? { means: within.means } : {}) };
}

/** A subject's value of a measure as an on-average or a total condition reads it. */
const valueOf = (s: Subject, m: MeasureCondition): number | null =>
  m.metric === 'distance' ? s.distance : m.metric === 'duration' ? s.duration : m.metric === 'speed' ? s.pace : m.metric === 'heartRate' ? s.heartRate : s.means?.[m.metric] ?? null;

/** True when a segment meets the conditions on its averages (pace, heart rate, any metric), its distance and its duration. */
export function meetsConditions(c: Conditions, s: Subject): boolean {
  return c.measures.every((m) => (m.on !== 'avg' && m.on !== 'total') || inRange(valueOf(s, m), m.min, m.max));
}

/** The conditions to hold in every 10 s window of a segment. */
export const everyWindow = (c: Conditions) => c.measures.filter((m) => m.on === 'every' && bounded(m));

/** True when the conditions set something to hold in every 10 s window. */
export const hasAlways = (c: Conditions): boolean => everyWindow(c).length > 0;

const WINDOW = 10;

/** A metric's value in the 10 s window i of a run: a pace in s/km, the efficiency of its speed and heart rate. */
export function windowValue(run: RunFile, metric: string, i: number): number | null {
  const w = run.windows;
  if (metric === 'efficiency') return efficiencyOf((w.values.speed?.[i] ?? null), (w.values.heartRate?.[i] ?? null));
  if (isPace(metric)) return secondsPerKm(w.values[metric]?.[i] ?? null);
  return w.values[metric]?.[i] ?? null;
}

/**
 * A statistic of a metric over the 10 s windows with movement whose centre lies in [from, to) s
 * of a run: pace in s/km (so its minimum is the fastest window), efficiency per window.
 */
export function windowStat(run: RunFile, metric: BlockMetric, stat: Stat, from = 0, to = Infinity): number | null {
  const w = run.windows;
  const vals: number[] = [];
  for (let i = 0; i < w.start.length; i++) {
    const centre = w.start[i] + WINDOW / 2;
    if (centre < from || centre >= to || w.flags.stopped[i]) continue;
    const v = windowValue(run, metric, i);
    if (v !== null) vals.push(v);
  }
  if (!vals.length) return null;
  if (stat === 'avg') return vals.reduce((a, b) => a + b, 0) / vals.length;
  vals.sort((a, b) => a - b);
  if (stat === 'min') return vals[0];
  if (stat === 'max') return vals[vals.length - 1];
  const mid = (vals.length - 1) / 2;
  return (vals[Math.floor(mid)] + vals[Math.ceil(mid)]) / 2;
}
