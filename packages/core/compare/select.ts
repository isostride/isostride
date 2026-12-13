import { fitWithCovariate, mean, sd, linearFit } from '@isostride/core/stats';
import { TAG, contextValue, dimensionOf, dimensionsWith, reasonText, type BlockInstance, type BlockMetric } from '@isostride/core/blocks';
import { fromPace, number, paceUnit, t, toPace } from '@isostride/core/i18n';
import { isPace, metricInfo, minSec, secondsPerKm, type IndexedRun, type MetricInfo } from '@isostride/core/kernel';

/** A metric's name, from the catalog of metrics (ADR "Metrics from the file"), in the language in use. */
export const metricLabel = (metric: BlockMetric, catalog?: readonly MetricInfo[] | null): string => t(metricInfo(metric, catalog).name);


/**
 * What a split of the efforts goes by (the series of Compare, the two groups of an A/B comparison, a filter): a dimension of the
 * registry (ADR "OLAP over flat facts": "shoes", "tag:<kind id>", "measured:weight", "weekday" …). The "tags.<kind id>" of the
 * links of before reads as "tag:<kind id>".
 */
export type ContextField = string;
export const fieldKey = (f: string): string => (f.startsWith('tags.') ? TAG + f.slice(5) : f);
const dimOf = (f: string) => dimensionOf(fieldKey(f));

/** The runs' rows of the index, by id. */
export type RunRows = ReadonlyMap<string, IndexedRun>;

/**
 * An effort's run as its row of the index (the context as it is now, the Log's values of its day with it), or, with no row at
 * hand, the copy of the context the effort was detected with.
 */
export function rowOf(i: BlockInstance, runs?: RunRows): IndexedRun {
  return runs?.get(i.runId) ?? ({ id: i.runId, startTime: i.runStart, ...i.context.run, temperature: i.context.day?.temperature, form: i.context.day?.form } as unknown as IndexedRun);
}

/** An effort's value of a dimension; null when its run has none. */
export function fieldValue(field: ContextField, i: BlockInstance, runs?: RunRows): string | number | null {
  return dimOf(field)?.of(rowOf(i, runs)) ?? null;
}

/** The dimensions a split can go by: the registry's but what is no dimension (the title, the count of laps, a threshold), with the runner's kinds of tag the runs have. */
export function contextFieldsOf(instances: BlockInstance[], runs?: RunRows): ContextField[] {
  const kinds = [...new Set(instances.flatMap((i) => Object.keys(rowOf(i, runs).tags ?? {})))];
  return dimensionsWith(kinds).filter((d) => !d.filterOnly).map((d) => d.key);
}

/** A dimension's name: the app's (shown with t()), a kind of tag by the names given (by kind id). */
export function fieldLabel(field: ContextField, names: Record<string, string> = {}): string {
  const d = dimOf(field);
  if (!d) return field;
  return d.key.startsWith(TAG) ? names[d.name] ?? t('Tag') : names[d.key] ?? t(d.name);
}

/** True for a dimension of numbers (the Log's values, the hour, the temperature): split in two at a cut, below it and from it on. */
export const isRange = (field: ContextField): boolean => dimOf(field)?.kind === 'range';

/** The two sides of a cut, as series' keys. */
export const BELOW = '<';
export const FROM = '≥';

/**
 * Where a range splits by default: the runs' median value (each run once; of an even count the upper one), so its two sides
 * hold about as many runs and the cut is a value one of them had.
 */
export function cutOf(field: ContextField, instances: BlockInstance[], runs?: RunRows): number | null {
  const byRun = new Map(instances.map((i) => [i.runId, fieldValue(field, i, runs)]));
  const vs = [...byRun.values()].filter((v): v is number => typeof v === 'number').sort((a, b) => a - b);
  return vs.length ? vs[vs.length >> 1] : null;
}

/** An effort's series under a split: its value of a dimension of members, its side of the cut of a range; null with none. */
export function splitOf(field: ContextField, i: BlockInstance, cut: number | null, runs?: RunRows): string | null {
  const v = fieldValue(field, i, runs);
  if (typeof v !== 'number') return v;
  return cut === null ? null : v < cut ? BELOW : FROM;
}

/** A value of a range in the units chosen: a pace as m:ss, else a number (to a tenth) with its unit. */
export function rangeText(field: ContextField, v: number): string {
  const d = dimOf(field);
  const u = d?.pace ? paceUnit() : d?.unit?.() ?? '';
  return `${d?.pace ? minSec(toPace(v)) : number(+v.toFixed(1))}${u ? ` ${u}` : ''}`;
}

/** A value of a range read back from what the runner typed (m:ss for a pace, a comma or a point); null when it does not read. */
export function parseRange(field: ContextField, text: string): number | null {
  if (!text.trim()) return null;
  if (dimOf(field)?.pace) {
    const [m, s] = text.split(':').map(Number);
    return Number.isFinite(m) ? fromPace(m * 60 + (s || 0)) : null;
  }
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** A series' name under a split: a side of the cut ("Weight under 71.2 kg"), a member in words, or the value. */
export function splitName(field: ContextField, key: string, cut: number | null, names: Record<string, string> = {}): string {
  const d = dimOf(field);
  if ((key === BELOW || key === FROM) && cut !== null && d?.kind === 'range') {
    const words = { name: fieldLabel(field, names), value: rangeText(field, cut) };
    return key === BELOW ? t('{name} under {value}', words) : t('{name} {value} or more', words);
  }
  return d?.member ? t(d.member(key)) : contextValue(key);
}

export { contextValue } from '@isostride/core/blocks';
export type ContextFilter = Partial<Record<ContextField, string | null>>;

/** The value an instance has for a metric: pace in s/km for speed, else the mean. */
export function valueOf(i: BlockInstance, metric: BlockMetric): number | null {
  const v = i.metrics[metric];
  // A metric an older algorithm did not compute (missing from the file) is no value either.
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return isPace(metric) ? secondsPerKm(v) : v;
}

/** The device behind a metric: a new device starts a new series (spec section 3, provenance). */
export function sourceOf(i: BlockInstance, metric: BlockMetric): string {
  return metric === 'heartRate' ? i.context.run.heartRateSource : i.context.run.device;
}

export interface Rejected {
  instance: BlockInstance;
  reasons: string[];
}

export interface Selection {
  included: BlockInstance[];
  rejected: Rejected[];
}

/**
 * The instances of one definition that go into a result for one metric, and the
 * ones that do not with every reason: failed matching, a block too short or too
 * early for the metric, a context filter, or a fragment already counted (nesting).
 */
export function selectInstances(all: BlockInstance[], definitionId: string, metric: BlockMetric, filter: ContextFilter = {}): Selection {
  const included: BlockInstance[] = [];
  const rejected: Rejected[] = [];
  const mine = all.filter((i) => i.definitionId === definitionId).sort((a, b) => a.runStart.localeCompare(b.runStart) || a.start - b.start);
  for (const i of mine) {
    const reasons = [...i.reasons];
    if (valueOf(i, metric) === null) reasons.push(t('{metric}: not recorded', { metric: metricLabel(metric).toLowerCase() }));
    for (const [field, want] of Object.entries(filter) as [ContextField, string | null | undefined][]) {
      if (want === undefined) continue;
      const have = fieldValue(field, i);
      if (have !== want) reasons.push(t('filtered out: {field} is {value}', { field: fieldLabel(field).toLowerCase(), value: have ?? t('not set') }));
    }
    // Nesting: one fragment of a run enters a result once.
    const overlap = included.find((o) => o.runId === i.runId && i.start < o.end && o.start < i.end);
    if (!reasons.length && overlap) reasons.push(t('overlaps an included effort of the same run (min {from}–{to})', { from: Math.floor(overlap.start / 60), to: Math.ceil(overlap.end / 60) }));
    if (reasons.length) rejected.push({ instance: i, reasons });
    else included.push(i);
  }
  return { included, rejected };
}

export interface Corrected {
  instance: BlockInstance;
  raw: number;
  corrected: number;
}

/**
 * What a correction for pace leaves to compare: the effect of what is compared (the difference B − A of
 * the groups, or the change per day of a trend) at one pace, its standard error and degrees of freedom,
 * and the spread of the runs about the fit (core/stats, fitWithCovariate).
 */
export interface PaceFit {
  effect: number;
  se: number;
  df: number;
  residual: number;
}

/**
 * Corrects the metric for the residual pace difference left after strict matching (spec section 5):
 * each value moved to the mean pace by the slope of the metric on pace. A pace (pace, effort pace:
 * isPace of the kernel) is not corrected. Too few runs, or a slope the data do not settle: raw values,
 * and no fit.
 *
 * The slope must not hold what is being compared, and what it costs to estimate belongs in the interval
 * of what is compared (as reviews found). So the metric is fitted on what is compared and on
 * pace together, the run the unit (each run once: the means of its efforts):
 * - with `groupOf` (A/B), the group and the pace: the slope inside the groups (over both together a
 *   difference between them that goes with a difference of pace became "the effect of pace" and was
 *   taken away: +5 bpm read as +0.4);
 * - with `overTime` (a trend), the day and the pace: over months the pace itself improves, and a slope
 *   on pace alone took the trend away with it. When pace and time cannot be told apart, nothing is corrected.
 * `fit` is that fit's answer for what is compared; the corrected values are for showing (their runs'
 * means lie about the same line, or differ by the same difference).
 */
export function correctForPace(instances: BlockInstance[], metric: BlockMetric, by: { groupOf?: (i: BlockInstance) => string | null; overTime?: boolean } = {}): { points: Corrected[]; fit: PaceFit | null } {
  const rows = instances.map((i) => ({ instance: i, raw: valueOf(i, metric)!, pace: i.context.block.pace }));
  const raw = () => ({ points: rows.map((r) => ({ instance: r.instance, raw: r.raw, corrected: r.raw })), fit: null });
  if (isPace(metric) || rows.length < 3) return raw();
  const byRun = new Map<string, typeof rows>();
  for (const r of rows) byRun.set(r.instance.runId, [...(byRun.get(r.instance.runId) ?? []), r]);
  const runs = [...byRun.values()].map((g) => ({ of: g[0].instance, raw: mean(g.map((r) => r.raw)), pace: mean(g.map((r) => r.pace)) }));
  let slope: number;
  let fit: PaceFit | null = null;
  if (by.groupOf || by.overTime) {
    const t0 = Math.min(...runs.map((r) => Date.parse(r.of.runStart)));
    // A group as 0 or 1 (the first group met is 0: A/B gives its instances in A's and B's order of time, and names them itself).
    const groups = by.groupOf ? [...new Set(runs.map((r) => by.groupOf!(r.of) ?? ''))].sort() : [];
    if (by.groupOf && groups.length !== 2) return raw();
    const x = runs.map((r) => (by.groupOf ? groups.indexOf(by.groupOf(r.of) ?? '') : (Date.parse(r.of.runStart) - t0) / 86_400_000));
    const f = fitWithCovariate(runs.map((r) => r.raw), x, runs.map((r) => r.pace));
    if (!f) return raw();
    slope = f.covariate;
    fit = { effect: f.effect, se: f.se, df: f.df, residual: f.residual };
  } else {
    slope = linearFit(runs.map((r) => r.pace), runs.map((r) => r.raw)).slope;
  }
  if (!Number.isFinite(slope)) return raw();
  const mp = mean(runs.map((r) => r.pace));
  return { points: rows.map((r) => ({ instance: r.instance, raw: r.raw, corrected: r.raw - slope * (r.pace - mp) })), fit };
}

/** The noise threshold: the standard deviation of the metric between instances in the same context (spec section 5). */
export function noiseThreshold(values: number[]): number {
  return sd(values);
}

/**
 * The metric a screen opens on: the first in `order` with at least `enough` instances included
 * (enough for a verdict), else the first with any, else the first; so a block whose heart rate
 * is rarely usable (too short, too early, a long stop) opens on a metric that shows a result.
 */
export function firstUsableMetric(all: BlockInstance[], definitionId: string, order: BlockMetric[], enough = 5): BlockMetric {
  const n = new Map(order.map((m) => [m, selectInstances(all, definitionId, m).included.length]));
  return order.find((m) => n.get(m)! >= enough) ?? order.find((m) => n.get(m)! > 0) ?? order[0];
}

/** The most common reasons instances were left out, e.g. "pace (12)"; the condition's name only, in the language in use. */
export function reasonSummary(rejected: Rejected[], top = 3): string[] {
  const count = new Map<string, number>();
  // The matching's reasons (kept in English) read in the language in use, then named by their condition.
  for (const r of rejected) for (const reason of new Set(r.reasons.map((x) => reasonText(x).split(':')[0]))) count.set(reason, (count.get(reason) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, n]) => `${k} (${n})`);
}
