import { z } from 'zod';
import { blockKeysOf, chartKeysOf, hasRanges, lapTrend, secondsOf, selectedLaps, selectedPairs, selectedSeconds, selectionOf, windowSeriesOf, END_SECONDS, type BlockDefinition, type BlockInstance, type ValueRanges } from '@isostride/core/blocks';
import {
  AGGREGATES, ANALYSIS_VIEWS, BINS, MAX_ITEMS, aggregate, binWidthOf, computeTrend, effortsOfTrends, fieldLabel, firstUsableMetric, formatItems, isRange, linkRule, metricsShown, metricsUsed, parseItems, rangeText, readComparison, runAsEffort, runName,
  seriesFieldsOf, seriesOfField, splitAt, trendOf, withViews, type Aggregate, type AnalysisItem, type SeriesPoint,
} from '@isostride/core/compare';
import { readSaved } from '@isostride/core/edit';
import { readRunFile } from '@isostride/core/fs';
import { PACE_STEPS, dayOfTime, isPace, metricInfo, type MetricInfo } from '@isostride/core/kernel';
import { readScreens } from '@isostride/core/settings';
import { correlation, countIn, heatCells, histogramBins, binOf, mean, median, relationOf, sd, type Bins } from '@isostride/core/stats';
import { filterOf, runFilter, runId, runsOf, tool } from '../tool';
import { clock, csv, kept, localTime, metricText, rangeRow, round } from '../words';
import { ToolError, type Workspace } from '../workspace';
import { fileOf, lengthOf } from './runs';
import { nameOf, segmentsOf, within } from './segments';

/** More points than this are not listed: their series say what they come to. */
const MAX_POINTS = 1500;

/** A comparison as the tools take it: what is compared and how it is looked at. */
export const comparisonInput = {
  segments: z.array(z.string()).max(MAX_ITEMS).optional(), runs: z.array(z.string()).max(MAX_ITEMS).optional().describe('runs taken whole, beside the segments or alone'),
  metrics: z.array(z.string()).max(8).optional().describe('time: one or more. dist: one, or two for a heatmap. rel: the one on x, then the one on y. The first with enough efforts by default'),
  view: z.enum(ANALYSIS_VIEWS).optional().describe('time (by default): over the dates; dist: how the values are spread; rel: one metric against another'),
  series_by: z.string().optional().describe('a field whose values make the series of one segment\'s efforts: shoes, device, temperature, measured:weight, tag:<kind id>…; "items": the segments and runs themselves, as by default'),
  series_of: z.string().optional().describe('the segment series_by splits: the first by default'),
  split_at: z.number().optional().describe('where a field of numbers splits the efforts in two, in its own unit (a pace in s/km): the runs\' median by default'),
  resolution: z.enum(AGGREGATES).optional().describe('what a point is: each effort (by default), or the mean of each run, week or month'),
  bins: z.union([z.literal(BINS[0]), z.literal(BINS[1]), z.literal(BINS[2])]).optional().describe('of a distribution: the metric\'s own width by default'),
  evened: z.boolean().optional().describe('the pace\'s share taken out of the metric, so that a faster effort does not read as a change of form: true by default, as in the app; never in rel'),
};
type ComparisonInput = z.infer<z.ZodObject<typeof comparisonInput>>;

/** The metrics a comparison can take, in the app's order; one the folder does not hold is said. */
export function comparedMetrics(catalog: readonly MetricInfo[], asked: string[] = []): string[] {
  const held = blockKeysOf(catalog);
  const unknown = asked.filter((m) => !held.includes(m));
  if (unknown.length) throw new ToolError(`No metric ${unknown.join(', ')}: ${held.join(', ')}.`);
  return held;
}

/** The link of a comparison, as the app keeps it, from what a tool was given over the link it had. */
export async function comparisonQuery(ws: Workspace, a: ComparisonInput, before = '', known?: (id: string) => boolean): Promise<string> {
  const q = new URLSearchParams(before);
  if (a.segments || a.runs) {
    for (const id of a.segments ?? []) if (known && !known(id)) throw new ToolError(`No segment ${id}: list_segments gives them.`);
    for (const id of a.runs ?? []) await ws.run(id);
    const items: AnalysisItem[] = [...(a.segments ?? []).map((id) => ({ kind: 'block' as const, id })), ...(a.runs ?? []).map((id) => ({ kind: 'run' as const, id }))].map((i, slot) => ({ ...i, slot }));
    if (items.length > MAX_ITEMS) throw new ToolError(`A comparison holds at most ${MAX_ITEMS} segments and runs.`);
    q.set('items', formatItems(items));
  }
  if (!q.get('items')) throw new ToolError('A comparison takes segments or runs.');
  comparedMetrics(await ws.metrics(), a.metrics);
  if (a.metrics?.length) { for (const k of ['dx', 'dy', 'rx', 'ry', 'sw']) q.delete(k); q.set('m', a.metrics.join(',')); }
  if (a.view) {
    const [x, y] = a.metrics ?? (q.get('m') ?? '').split(',').filter(Boolean);
    if (a.view === 'time') q.delete('v'); else q.set('v', a.view);
    if (a.view === 'dist' && x) { q.set('dx', x); if (y) q.set('dy', y); else q.delete('dy'); }
    if (a.view === 'rel') {
      if (!y && !(q.get('rx') && q.get('ry'))) throw new ToolError('The relation takes two metrics: the one on x, then the one on y.');
      if (y) { q.set('rx', x); q.set('ry', y); }
    }
  }
  if (a.series_by === 'items') { for (const k of ['series', 'si', 'cut']) q.delete(k); }
  else if (a.series_by) {
    const of = parseItems(q.get('items')).find((i) => i.kind === 'block' && (!a.series_of || i.id === a.series_of));
    if (!of) throw new ToolError('series_by splits the efforts of a segment of the comparison.');
    const [{ efforts }] = await segmentsOf(ws, [of.id]);
    const fields = seriesFieldsOf(efforts.filter((i) => i.status === 'accepted'), await rowsOf(ws));
    if (!fields.includes(a.series_by)) throw new ToolError(`The efforts of ${of.id} hold no two values of "${a.series_by}". They can be split by ${fields.join(', ') || 'nothing'}.`);
    q.set('series', a.series_by);
    q.set('si', of.id);
    if (a.split_at === undefined) q.delete('cut');
  }
  if (a.split_at !== undefined) {
    if (!isRange(q.get('series') ?? '')) throw new ToolError('split_at cuts a field of numbers: give it with series_by (temperature, measured:weight…).');
    q.set('cut', String(a.split_at));
  }
  if (a.resolution) { if (a.resolution === 'effort') q.delete('agg'); else q.set('agg', a.resolution); }
  if (a.bins) q.set('bins', String(a.bins));
  if (a.evened === false) q.set('pace', 'raw'); else if (a.evened) q.delete('pace');
  return a.view ? withViews(q.toString(), [...ANALYSIS_VIEWS]) : q.toString();
}
const rowsOf = async (ws: Workspace) => new Map((await ws.runs()).map((r) => [r.id, r]));

/** How a metric is told in plain numbers: its column, its value to the decimals it is worth, its axis as the app draws it. */
function plain(key: string, catalog: readonly MetricInfo[]) {
  const info = metricInfo(key, catalog);
  const pace = isPace(key, catalog);
  return { key, column: `${key} (${pace ? 's/km' : info.unit || 'no unit'})`, minSpan: info.minSpan || 0, steps: pace ? PACE_STEPS : undefined, of: (v: number | null | undefined) => round(v, pace ? 0 : info.decimals + 1) ?? '' };
}
type Plain = ReturnType<typeof plain>;

/** The bins of one or more groups' values as rows: the range, each group's share of its own values and their number. */
function histogram(groups: { name: string; values: number[] }[], m: Plain, axis: { binWidth?: number; bins?: number }, count: string): string {
  const all = groups.flatMap((g) => g.values);
  if (!all.length) return 'No values.';
  const bins = histogramBins(all, { minSpan: m.minSpan, ...axis });
  const counts = groups.map((g) => countIn(bins, g.values));
  const w = (bins.hi - bins.lo) / bins.n;
  return csv(Array.from({ length: bins.n }, (_, i) => i).filter((i) => counts.some((c) => c[i])).map((i) => ({
    [`${m.key}_from`]: round(bins.lo + i * w, 3), to: round(bins.lo + (i + 1) * w, 3),
    ...Object.fromEntries(groups.flatMap((g, k) => { const of = groups.length > 1 ? `${g.name}: ` : ''; return [[`${of}share_percent`, round((100 * counts[k][i]) / (g.values.length || 1), 1)], [`${of}${count}`, counts[k][i]]]; })),
  })));
}
type Pair = { x: number; y: number };
function heatmap(groups: { name: string; points: Pair[] }[], x: Plain, y: Plain, width: (m: Plain) => number | undefined, bins?: number): string {
  const all = groups.flatMap((g) => g.points);
  if (!all.length) return 'No values.';
  const [xs, ys] = [heatCells(all.map((p) => p.x), { minSpan: x.minSpan, binWidth: width(x), bins }), heatCells(all.map((p) => p.y), { minSpan: y.minSpan, binWidth: width(y), bins })];
  const edge = (b: Bins, i: number) => round(b.lo + (i * (b.hi - b.lo)) / b.n, 3);
  return csv(groups.flatMap((g) => {
    const cells = new Map<number, number>();
    for (const p of g.points) { const k = binOf(ys, p.y) * xs.n + binOf(xs, p.x); cells.set(k, (cells.get(k) ?? 0) + 1); }
    return [...cells].sort((a, b) => a[0] - b[0]).map(([k, n]) => ({ series: g.name, [`${x.key}_from`]: edge(xs, k % xs.n), [`${x.key}_to`]: edge(xs, (k % xs.n) + 1), [`${y.key}_from`]: edge(ys, Math.floor(k / xs.n)), [`${y.key}_to`]: edge(ys, Math.floor(k / xs.n) + 1), points: n }));
  }));
}
/** One metric against another as the app draws it: the mean of y in each bin of x, and the correlation. */
function relation(groups: { name: string; points: Pair[] }[], x: Plain, y: Plain, minPerBin: number) {
  const r = relationOf(groups.map((g) => g.points), x, y, minPerBin);
  if (!r) return { none: 'Under two points with both metrics.' };
  return kept({
    correlation: round(r.r, 2), correlation_of_each: groups.length > 1 ? Object.fromEntries(groups.map((g) => [g.name, g.points.length > 2 ? round(correlation(g.points), 2) : null])) : null,
    bins: csv(groups.flatMap((g, k) => r.bins[k].map((b) => ({ ...(groups.length > 1 ? { series: g.name } : {}), [`${x.key}_from`]: round(b.a, 3), [`${x.key}_to`]: round(b.b, 3), [`mean ${y.column}`]: y.of(b.mean), sd: y.of(b.sd), points: b.n })))),
  });
}
const both = (points: SeriesPoint[], x: string, y: string): Pair[] => points.flatMap((p) => (p.mean[x] !== null && p.mean[y] !== null ? [{ x: p.mean[x]!, y: p.mean[y]! }] : []));
/** When a point is: an effort's or a run's start, a week's Monday, a month. */
const when = (p: SeriesPoint, by: Aggregate) => { const at = new Date(p.t).toISOString(); return by === 'week' ? `week of ${dayOfTime(new Date(p.t - 3 * 86_400_000).toISOString())}` : by === 'month' ? dayOfTime(at).slice(0, 7) : localTime(at); };

const bound = z.object({ min: z.number().nullable(), max: z.number().nullable() }).strict();
const RUN_VIEWS = ['figures', 'laps', 'dist', 'rel'] as const;

export const viewTools = [
  tool({
    name: 'view_comparison', title: 'A comparison as the app draws it', kind: 'read',
    description: 'What the runner sees on the Comparisons screen, in numbers: up to 4 segments and whole runs, or one segment\'s efforts split by a field (shoes, temperature, weight, a tag…), over time, as a distribution or one metric against another, each point an effort, run, week or month. Give saved to open a comparison kept in the app; what is given beside it changes that view only. Like the screen it describes and gives no verdict: compare_segments says whether a change stands out of the noise, compare_groups whether two groups differ.',
    input: { saved: z.string().optional().describe('the id of a saved comparison, from list_saved'), ...comparisonInput, filter: runFilter.optional().describe('only the efforts of these runs') },
    run: async (ws, a) => {
      const saved = a.saved ? (await readSaved(ws.folder, 'analyses')).find((x) => x.id === a.saved) : undefined;
      if (a.saved && !saved) throw new ToolError(`No saved comparison ${a.saved}: list_saved gives them.`);
      const params = new URLSearchParams(await comparisonQuery(ws, a, saved?.query));
      const [catalog, rows, settings, screens, options] = [await ws.metrics(), await rowsOf(ws), await ws.settings(), await readScreens(ws.folder), await ws.options()];
      const runs = new Set(runsOf([...rows.values()], filterOf(a.filter)).map((r) => r.id));
      const leftOut: string[] = [];
      const items: { id: string; name: string; def: BlockDefinition | null; efforts: BlockInstance[] }[] = [];
      for (const i of parseItems(params.get('items'))) {
        if (i.kind === 'run') {
          const r = rows.get(i.id);
          if (r) items.push({ id: i.id, name: `Run ${runName(r.startTime, r.distance, r.title)}`, def: null, efforts: [] }); else leftOut.push(`run ${i.id}: no longer there`);
          continue;
        }
        const rule = i.kind === 'rule' ? linkRule(i.id, saved?.segments) : null;
        if (i.kind === 'rule') {
          if (rule) items.push({ id: i.id, name: nameOf(rule), def: rule, efforts: within(await ws.instancesOf(rule), runs) }); else leftOut.push('a segment never saved');
          continue;
        }
        const [found] = await segmentsOf(ws, [i.id]).catch((e: unknown) => { if (saved && !a.segments && e instanceof ToolError) return []; throw e; });
        if (found) items.push({ id: i.id, name: nameOf(found.def), def: found.def, efforts: within(found.efforts, runs) }); else leftOut.push(`segment ${i.id}: no longer there`);
      }
      if (!items.length) throw new ToolError(`Nothing left to compare: ${leftOut.join('; ')}.`);
      const keys = comparedMetrics(catalog);
      const firstSegment = items.find((i) => i.def);
      const link = readComparison(params, keys, firstSegment ? firstUsableMetric(firstSegment.efforts, firstSegment.def!.id, keys) : 'speed');
      const [used, shown] = [metricsUsed(link), metricsShown(link)];
      const effortsOf = async (i: typeof items[number]) => {
        if (i.def) return effortsOfTrends(used.map((m) => [m, computeTrend(i.efforts, i.def!.id, m, {}, link.evened)]), link.evened);
        const f = runs.has(i.id) ? await readRunFile(ws.folder, i.id) : null;
        return f ? [runAsEffort(f, used)] : [];
      };
      // The series: the items, or a field's values of one segment's efforts.
      const split = items.find((i) => i.def && i.id === link.of) ?? firstSegment;
      const splitEfforts = split ? await effortsOf(split) : [];
      const instances = new Map((split?.efforts ?? []).map((i) => [i.id, i]));
      const taken = splitEfforts.flatMap((e) => { const i = instances.get(e.id); return i ? [i] : []; });
      const fields = seriesFieldsOf(taken, rows);
      const field = link.field && fields.includes(link.field) ? link.field : null;
      const at = field ? splitAt(field, taken, link.cut, rows) : null;
      const names = Object.fromEntries((options.kinds ?? []).map((k) => [k.id, k.name]));
      const by: Aggregate = link.kind === 'dist' ? 'effort' : link.by;
      const raw = field ? seriesOfField(splitEfforts, (id) => instances.get(id), field, at, rows, names) : await Promise.all(items.map(async (i) => ({ key: i.id, label: i.name, efforts: await effortsOf(i) })));
      // Two segments of one name are told apart by their ids.
      const series = raw.map((s) => ({ ...s, name: raw.filter((x) => x.label === s.label).length > 1 ? `${s.label} [${s.key}]` : s.label, points: aggregate(s.efforts, used, by) }));
      const metrics = shown.map((m) => plain(m, catalog));
      const width = (m: Plain) => binWidthOf(settings.zones[m.key], m.minSpan, m.steps, screens.bins[m.key]);
      const values = (points: SeriesPoint[], m: string) => points.flatMap((p) => (p.mean[m] === null ? [] : [p.mean[m]!]));
      const [x, y] = metrics;
      const points = series.flatMap((s) => s.points.filter((p) => shown.some((m) => p.mean[m] !== null)).map((p) => ({
        series: s.name, when: when(p, by), ...(by === 'effort' ? {} : { efforts: p.n }),
        ...Object.fromEntries(metrics.map((m) => [m.column, m.of(p.mean[m.key])])),
        run: new Set(p.efforts.map((e) => e.runId)).size === 1 ? p.efforts[0].runId : '',
      })));
      return kept({
        comparison: kept({
          name: saved?.name, about: saved?.description, view: link.kind, metrics: shown, of: field ? split!.name : null,
          series_by: field ? `${field} (${fieldLabel(field, names)})` : 'the segments and runs', split_at: at !== null && field ? rangeText(field, at) : null,
          a_point_is: by === 'effort' ? 'an effort (a run added whole: its average)' : `the mean of a ${by}'s efforts`, evened_to_one_pace: link.evened,
          can_be_split_by: fields, left_out: leftOut,
        }),
        series: series.map((s) => kept({
          name: s.name, id: field ? null : s.key, points: s.points.length, efforts: s.efforts.length, runs: new Set(s.efforts.map((e) => e.runId)).size,
          metrics: Object.fromEntries(metrics.map((m) => {
            const v = values(s.points, m.key);
            const f = link.kind === 'time' ? trendOf(s.points, m.key) : null;
            return [m.key, v.length ? kept({ points: v.length, mean: metricText(m.key, mean(v), catalog), median: metricText(m.key, median(v), catalog), sd: v.length > 1 ? m.of(sd(v)) : null, trend_line: f ? { from: metricText(m.key, f.v0, catalog), to: metricText(m.key, f.v1, catalog), noise: m.of(f.noise) } : null }) : 'no value'];
          })),
        })),
        ...(link.kind === 'dist' ? (y
          ? { heatmap: heatmap(series.map((s) => ({ name: s.name, points: both(s.points, x.key, y.key) })), x, y, width, link.bins ?? undefined) }
          : { distribution: histogram(series.map((s) => ({ name: s.name, values: values(s.points, x.key) })), x, { binWidth: width(x), bins: link.bins ?? undefined }, 'efforts') }) : {}),
        ...(link.kind === 'rel' ? { relation: y ? relation(series.map((s) => ({ name: s.name, points: both(s.points, x.key, y.key) })), x, y, 2) : 'One metric only.' } : {}),
        points: link.kind === 'dist' ? null : points.length > MAX_POINTS ? `${points.length} points: take a resolution of run, week or month, or a filter, to have them listed.` : csv(points),
      });
    },
  }),
  tool({
    name: 'view_run', title: 'A run looked into, as the app draws it', kind: 'read',
    description: `What the runner sees on the Run screen when they select a part of a run, in numbers. figures: the statistics of the selection. laps: the laps one by one in each metric, which of them are the work and which the rest, how each metric moved over the work laps, how far the heart rate fell after each. dist: the time spent at each value. rel: one metric against another over the run's 10 s windows. Select by from_s and to_s, and by values with where: only the seconds at 140–150 bpm, say.`,
    input: {
      id: runId, view: z.enum(RUN_VIEWS).optional().describe('figures by default'),
      metrics: z.array(z.string()).min(1).max(12).optional().describe('laps and dist: the pace and the heart rate by default. rel: two, the one on x, then the one on y'),
      from_s: z.number().min(0).optional(), to_s: z.number().min(0).optional(),
      where: z.record(z.string(), bound).optional().describe('the values kept, of each metric: {"heartRate":{"min":140,"max":150}}; a pace in s/km'),
      lap_end: z.boolean().optional().describe(`laps: each lap by its last ${END_SECONDS} s, not its mean; in intervals the heart rate there says more`),
      bins: z.number().int().min(4).max(60).optional().describe('dist: the metric\'s own width by default'),
    },
    run: async (ws, a) => {
      const row = await ws.run(a.id);
      const run = await fileOf(ws, a.id);
      const held = chartKeysOf(run);
      const view = a.view ?? 'figures';
      const metrics = a.metrics ?? ['speed', 'heartRate'].filter((m) => held.includes(m));
      const unknown = [...metrics, ...Object.keys(a.where ?? {})].filter((m) => !held.includes(m));
      if (unknown.length) throw new ToolError(`Not recorded in this run: ${unknown.join(', ')}. It has ${held.join(', ')}.`);
      const end = lengthOf(run);
      const [from, to] = [a.from_s ?? 0, Math.min(a.to_s ?? end, end)];
      if (from >= to) throw new ToolError(`The part ends before it starts: the run is ${Math.round(end)} s long.`);
      const where: ValueRanges | null = a.where ? Object.fromEntries(Object.entries(a.where).map(([k, r]) => [k, [r]])) : null;
      const seconds = secondsOf(run);
      const s = selectionOf(run, seconds, from, to, hasRanges(where) ? where : null);
      if (s.keep && !s.seconds) throw new ToolError('No moment of the run holds these values.');
      const of = metrics.map((m) => plain(m, run.metrics));
      const out: Record<string, unknown> = { run: { id: row.id, start: localTime(row.startTime), ...(row.title ? { title: row.title } : {}) }, selection: view === 'figures' ? rangeRow(s, run.metrics) : { from_s: round(s.from), to_s: round(s.to), moving_time: clock(s.moving), ...(s.keep ? { where: a.where } : {}) } };
      if (view === 'laps') {
        const laps = selectedLaps(run, s, metrics, { end: a.lap_end, cut: a.from_s !== undefined || a.to_s !== undefined });
        if (run.laps.length < 2) throw new ToolError('The run has one lap only: dist, rel or get_run\'s kilometres say more of it.');
        const work = laps.map((l) => l.work);
        out.each_lap_by = a.lap_end ? `its last ${END_SECONDS} s` : 'its mean';
        out.laps = csv(laps.map((l) => ({
          lap: l.lap + 1, part: l.work ? 'work' : 'rest', ...(l.part ? { cut_by_the_selection: 'yes' } : {}), distance_m: round(run.laps[l.lap].distance), time: clock(run.laps[l.lap].duration),
          ...Object.fromEntries(of.map((m, k) => [m.column, m.of(l.values[k])])), heart_rate_fell_in_the_first_minute_bpm: round(l.recovery) ?? '',
        })));
        out.over_the_work_laps = kept(Object.fromEntries(of.map((m, k) => { const f = lapTrend(laps.map((l) => l.values[k]), work); return [m.key, f ? { first: metricText(m.key, f.first, run.metrics), last: metricText(m.key, f.last, run.metrics), change_percent: round(f.change, 1) } : null]; })));
      }
      if (view === 'dist') {
        const [values, settings, screens] = [selectedSeconds(seconds, s), await ws.settings(), await readScreens(ws.folder)];
        out.distribution = Object.fromEntries(of.map((m) => {
          const v = values[m.key] ?? [];
          return [m.key, v.length ? { mean: metricText(m.key, s.metrics[m.key]?.avg ?? mean(v), run.metrics), median: metricText(m.key, median(v), run.metrics), time: histogram([{ name: 'run', values: v }], m, { binWidth: a.bins ? undefined : binWidthOf(settings.zones[m.key], m.minSpan, m.steps, screens.bins[m.key]), bins: a.bins }, 'seconds') } : 'no value here'];
        }));
      }
      if (view === 'rel') {
        if (of.length !== 2) throw new ToolError('The relation takes two metrics: the one on x, then the one on y.');
        out.relation = relation([{ name: 'run', points: selectedPairs(run, windowSeriesOf(run), s, metrics[0], metrics[1]) }], of[0], of[1], 3);
      }
      return out;
    },
  }),
];
