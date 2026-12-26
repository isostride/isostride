import { RULE_TOLERANCES, decodeRule, ruleName, type BlockDefinition, type BlockInstance, type BlockMetric } from '@isostride/core/blocks';
import { t } from '@isostride/core/i18n';
import type { RunFile } from '@isostride/core/kernel';
import { runMean } from './analysis';
import { viewsOf, type AnalysisView } from './saved';
import { BELOW, contextFieldsOf, cutOf, fieldKey, fieldValue, isRange, splitName, splitOf, type ContextField, type RunRows } from './select';
import { AGGREGATES, OTHER, seriesByValue, type Aggregate, type SeriesEffort } from './series';
import type { TrendResult } from './trend';

/**
 * A comparison as its link keeps it and its views take it: the Compare screen draws it, the MCP server tells it to an agent, both
 * by this (requirement "Agent works on the data folder").
 */

/** The resolutions of a distribution offered: its bins. */
export const BINS = [10, 20, 40];

/**
 * The metrics of the axes of a distribution and of a relation (the metrics chosen in each view, at its axes: a button at the x and
 * y axis with the choices, the same in x-y, the y of a distribution a second metric):
 * dx and dy (none: the share of the efforts, a histogram; one: a heatmap), rx and ry.
 */
export interface ViewAxes {
  dx: string;
  dy: string | null;
  rx: string | null;
  ry: string;
}

/** What a comparison's link says beside its items. */
export interface ComparisonLink {
  kind: AnalysisView;
  views: AnalysisView[];
  /** the metrics of Over time, a chart each */
  metrics: BlockMetric[];
  axes: ViewAxes;
  /** the field whose values make the series, of the segment `of` (the first when null); null: the items are the series */
  field: ContextField | null;
  of: string | null;
  /** where a field of numbers splits the efforts in two; the runs' median when null */
  cut: number | null;
  /** what a point is */
  by: Aggregate;
  /** the distribution's bins; the metric's own width when null */
  bins: number | null;
  /** each segment's values evened out to the same pace; never in a relation, whose axis may be the pace itself */
  evened: boolean;
}

/**
 * A comparison's link read: v (dist, rel; over time when left out), m (the metrics over time), dx, dy, rx, ry (the axes'; left out,
 * the first metrics; sw=1 of a link of before the other way), series and si (a field's values as series, of a segment), cut, agg,
 * bins, pace=raw. `keys`: the metrics the folder holds in their order; `first`: the metric shown when none is named.
 */
export function readComparison(link: { get(k: string): string | null; has(k: string): boolean; toString(): string }, keys: BlockMetric[], first: BlockMetric): ComparisonLink {
  const key = (k: string): BlockMetric | null => { const v = link.get(k); return v && keys.includes(v) ? v : null; };
  const given = (link.get('m') ?? '').split(',');
  const named = keys.filter((k) => given.includes(k));
  const metrics = named.length ? named : [first];
  const other = (k: string | null) => metrics.find((x) => x !== k) ?? keys.find((x) => x !== k) ?? null;
  const dx = key('dx') ?? metrics[0];
  const dy = key('dy');
  let ry = key('ry') ?? metrics[0];
  let rx = key('rx') ?? other(ry);
  if (rx === ry) rx = other(ry);
  if (link.get('sw') === '1' && !link.has('rx') && !link.has('ry') && rx) [rx, ry] = [ry, rx];
  const views = viewsOf(link.toString());
  // A link of the tabs of before: A/B opens the distribution.
  const v = link.get('v');
  const asked: AnalysisView = v === 'dist' || v === 'rel' ? v : link.get('tab') === 'ab' ? 'dist' : 'time';
  const kind = views.includes(asked) ? asked : views[0];
  const series = link.get('series');
  const cut = link.get('cut');
  const by = link.get('agg') as Aggregate | null;
  const bins = Number(link.get('bins'));
  return {
    kind, views, metrics, axes: { dx, dy: dy !== dx ? dy : null, rx, ry },
    field: series && series !== 'item' ? fieldKey(series) : null, of: link.get('si'),
    cut: cut !== null && cut !== '' && Number.isFinite(Number(cut)) ? Number(cut) : null,
    by: by && AGGREGATES.includes(by) ? by : 'effort', bins: BINS.includes(bins) ? bins : null,
    evened: link.get('pace') !== 'raw' && kind !== 'rel',
  };
}

/** What of a link a tile keeps of the view it was pinned from, beside its items and metrics. */
const TILE_KEYS = ['v', 'dx', 'dy', 'rx', 'ry', 'sw', 'series', 'si', 'cut', 'agg', 'bins', 'pace'];
/** The link a tile of the Dashboard keeps of a comparison as it is shown. */
export function tileQuery(link: { get(k: string): string | null }, items: string, metrics: readonly string[]): string {
  const rest = TILE_KEYS.flatMap((k) => { const v = link.get(k); return v ? [`&${k}=${encodeURIComponent(v)}`] : []; });
  // i18n-ignore: a link
  return `items=${items}&m=${metrics.join(',')}${rest.join('')}`;
}

/** The id the efforts of a rule that lives in a link carry. */
export const linkRuleId = (code: string) => `q:${code}`;
/**
 * The segment a link carries as its rule, or one a saved comparison keeps with it (`carried`, by its code); null when the code
 * is neither (a segment of one tab, not saved).
 */
export function linkRule(code: string, carried?: Record<string, BlockDefinition>): BlockDefinition | null {
  if (carried?.[code]) return { ...carried[code], id: linkRuleId(code) };
  const rule = decodeRule(code);
  return rule ? { id: linkRuleId(code), name: ruleName(rule), origin: 'manual', status: 'active', createdAt: '', params: { type: 'rule', ...rule }, tolerances: { ...RULE_TOLERANCES } } : null;
}

/** A segment's efforts as the views take them, each metric's value from its trend (evened out to one pace, or as recorded), in time order. */
export function effortsOfTrends(trends: Iterable<[BlockMetric, TrendResult | undefined]>, evened: boolean): SeriesEffort[] {
  const byId = new Map<string, SeriesEffort>();
  for (const [metric, trend] of trends) {
    for (const p of trend?.series.flatMap((s) => s.points) ?? []) {
      const e = byId.get(p.instance.id) ?? { id: p.instance.id, runId: p.instance.runId, t: Date.parse(p.date), values: {} };
      e.values[metric] = evened ? p.corrected : p.raw;
      byId.set(p.instance.id, e);
    }
  }
  return [...byId.values()].sort((a, b) => a.t - b.t);
}

/** A run added whole, as the views take it: one effort, of its averages. */
export const runAsEffort = (f: RunFile, metrics: readonly BlockMetric[]): SeriesEffort => ({ id: `run:${f.id}`, runId: f.id, t: Date.parse(f.startTime), values: Object.fromEntries(metrics.map((m) => [m, runMean(f, m)])) });

/** The fields that can make series of the efforts: every dimension they hold two values of or more. */
export const seriesFieldsOf = (efforts: BlockInstance[], runs?: RunRows): ContextField[] =>
  contextFieldsOf(efforts, runs).filter((f) => new Set(efforts.map((i) => fieldValue(f, i, runs)).filter((v) => v !== null && v !== '')).size >= 2);

/** Where a field splits the efforts: a field of numbers at the cut given, else at the runs' median; null for one of members. */
export const splitAt = (field: ContextField, efforts: BlockInstance[], cut: number | null, runs?: RunRows): number | null => (isRange(field) ? cut ?? cutOf(field, efforts, runs) : null);

/** The series a field makes of a segment's efforts, named: each value its own (a field of numbers in two at `at`), the rest together. */
export function seriesOfField(efforts: SeriesEffort[], instanceOf: (id: string) => BlockInstance | undefined, field: ContextField, at: number | null, runs?: RunRows, names: Record<string, string> = {}): { key: string; label: string; efforts: SeriesEffort[] }[] {
  return seriesByValue(efforts, (e) => { const i = instanceOf(e.id); return i ? splitOf(field, i, at, runs) : null; })
    // The side below the cut first, whichever holds more: its colour stays as the cut moves.
    .sort((a, b) => (isRange(field) ? +(b.key === BELOW) - +(a.key === BELOW) : 0))
    .map((s) => ({ ...s, label: s.key === OTHER ? t('other') : s.key ? splitName(field, s.key, at, names) : t('not set') }));
}

/** The metrics the view shown takes: Over time's charts, or its axes. */
export const metricsShown = ({ kind, metrics, axes }: Pick<ComparisonLink, 'kind' | 'metrics' | 'axes'>): BlockMetric[] =>
  (kind === 'time' ? metrics : kind === 'dist' ? [axes.dx, axes.dy] : [axes.rx, axes.ry]).filter((k): k is string => !!k);
/** Every metric of a comparison, those of the views not shown too: an effort with a value of any of them is in it. */
export const metricsUsed = ({ metrics, axes }: Pick<ComparisonLink, 'metrics' | 'axes'>): BlockMetric[] =>
  [...new Set([...metrics, axes.dx, axes.dy, axes.rx, axes.ry].filter((k): k is string => !!k))];
