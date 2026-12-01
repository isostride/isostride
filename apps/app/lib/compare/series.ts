import { linearFit, mean, sd } from '@/lib/stats';

/**
 * Compare's series and what a point of them is (the runner's "split by oraz wykres over time ... czy nie mozna tego
 * zgeneralizowac do ..... series i aggregated by?", answered: no verdict, every view aggregated, up to 6 series and the rest
 * "other"): the efforts of a series gathered by effort, run, week or month, each gathering a point with the mean of each metric
 * and its standard deviation.
 */

/** What a point of a series is: an effort, a run (its efforts' mean), a week or a month (theirs). */
export type Aggregate = 'effort' | 'run' | 'week' | 'month';
export const AGGREGATES: Aggregate[] = ['effort', 'run', 'week', 'month'];

/** The most series a field makes; its other values together as one more. */
export const MAX_SERIES = 6;
/** The key of the series of the other values of a field. */
export const OTHER = '~other';

/** An effort as a series takes it: its id, its run, its time (ms) and each metric's value (corrected for pace when chosen). */
export interface SeriesEffort {
  id: string;
  runId: string;
  t: number;
  values: Record<string, number | null>;
}

/** A point of a series: what it gathers, its time, how many efforts, and each metric's mean and standard deviation. */
export interface SeriesPoint {
  key: string;
  t: number;
  n: number;
  mean: Record<string, number | null>;
  sd: Record<string, number | null>;
  efforts: SeriesEffort[];
}

const DAY = 86_400_000;

/** The Monday a time's week starts on, local midnight. */
function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** What an effort is gathered into: itself, its run, its week (its Monday) or its month. */
export function bucketOf(e: SeriesEffort, by: Aggregate): string {
  if (by === 'effort') return e.id;
  if (by === 'run') return e.runId;
  const d = new Date(e.t);
  if (by === 'week') return `w${weekStart(e.t)}`;
  return `m${d.getFullYear()}-${d.getMonth()}`;
}

/** The time a gathering is drawn at: an effort's or a run's own, the middle of a week or of a month. */
function timeOf(efforts: SeriesEffort[], by: Aggregate): number {
  if (by === 'effort' || by === 'run') return mean(efforts.map((e) => e.t));
  if (by === 'week') return weekStart(efforts[0].t) + 3.5 * DAY;
  const d = new Date(efforts[0].t);
  return new Date(d.getFullYear(), d.getMonth(), 15).getTime();
}

/** A series' efforts gathered as asked, in time order: each point its metrics' means and spreads. */
export function aggregate(efforts: SeriesEffort[], metrics: string[], by: Aggregate): SeriesPoint[] {
  const groups = new Map<string, SeriesEffort[]>();
  for (const e of efforts) { const k = bucketOf(e, by); groups.set(k, [...(groups.get(k) ?? []), e]); }
  return [...groups.entries()].map(([key, es]) => {
    const m: Record<string, number | null> = {};
    const s: Record<string, number | null> = {};
    for (const metric of metrics) {
      const vs = es.map((e) => e.values[metric]).filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
      m[metric] = vs.length ? mean(vs) : null;
      s[metric] = vs.length > 1 ? sd(vs) : null;
    }
    return { key, t: timeOf(es, by), n: es.length, mean: m, sd: s, efforts: es };
  }).sort((a, b) => a.t - b.t);
}

/** The series a field makes of the efforts: each value its own, the most frequent first, beyond MAX_SERIES the rest together. */
export function seriesByValue<E>(efforts: E[], valueOf: (e: E) => string | null): { key: string; efforts: E[] }[] {
  const by = new Map<string, E[]>();
  for (const e of efforts) { const v = valueOf(e) ?? ''; by.set(v, [...(by.get(v) ?? []), e]); }
  const sorted = [...by.entries()].sort((a, b) => b[1].length - a[1].length);
  const kept = sorted.slice(0, sorted.length > MAX_SERIES ? MAX_SERIES - 1 : MAX_SERIES).map(([key, es]) => ({ key, efforts: es }));
  const rest = sorted.slice(kept.length).flatMap(([, es]) => es);
  return rest.length ? [...kept, { key: OTHER, efforts: rest }] : kept;
}

/** A series' straight line over time for a metric, with its noise (the points' spread about it); none under 3 points. */
export function trendOf(points: SeriesPoint[], metric: string): { t0: number; t1: number; v0: number; v1: number; noise: number } | null {
  const ps = points.filter((p) => p.mean[metric] !== null);
  if (ps.length < 3) return null;
  const x = ps.map((p) => (p.t - ps[0].t) / DAY);
  const y = ps.map((p) => p.mean[metric]!);
  const f = linearFit(x, y);
  const noise = sd(y.map((v, i) => v - (f.intercept + f.slope * x[i])));
  return { t0: ps[0].t, t1: ps[ps.length - 1].t, v0: f.intercept, v1: f.intercept + f.slope * x[x.length - 1], noise };
}

/**
 * The width of a bin of a metric's own (Auto): the runner's own from Settings, Screens, Compare (the runner's "daj do ustawien w
 * settings"; at first a beat of heart rate, a watt of power: "tetno co 1 uderzenie, moc co 1 wat"); else an eighth of its zones'
 * typical width (their median; "gesciej prosze": a quarter was too coarse), or of the least range its axis shows without zones,
 * made round (a pace's whole seconds of its steps; else 1, 2, 2.5, 5 × 10ⁿ), so the bins fall on the zones' boundaries, themselves
 * round. None without either.
 */
export function binWidthOf(boundaries: number[] | undefined, minSpan: number, steps?: number[], own?: number): number | undefined {
  if (own !== undefined && own > 0) return own;
  const widths = (boundaries ?? []).slice(1).map((b, i) => Math.abs(b - boundaries![i])).filter((d) => d > 0).sort((a, b) => a - b);
  const base = widths.length ? widths[Math.floor(widths.length / 2)] : minSpan;
  if (!(base > 0)) return undefined;
  const raw = base / 8;
  if (steps?.length) return steps.find((s) => s >= raw * 0.999) ?? steps[steps.length - 1];
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999)!;
}
