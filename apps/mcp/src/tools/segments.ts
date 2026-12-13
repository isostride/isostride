import { z } from 'zod';
import {
  RECOMMENDATIONS_PATH, RULE_TOLERANCES, SAVED_WORDS, TOTALS, asRule, asRuleDefinition, blockKeysOf, blockMetricsOf, definitionFromProfile, definitionFromRoute, definitionFromRule, fromRecommendation, predicates, readDefinitions, ruleName, ruleOf, shapeName,
  type BlockDefinition, type BlockInstance, type Conditions, type Recommendation, type Rule, type RuleShape,
} from '@isostride/core/blocks';
import { MIN_AB_INSTANCES, MIN_TREND_INSTANCES, changesByMetric, computeAb, computeTrend, describeAb, describeTrend, firstUsableMetric, reasonSummary, segmentName, similarName, valueOf, wordsOf } from '@isostride/core/compare';
import { similarOf, type SimilarStretch } from '@isostride/core/detection';
import { changeDefinitions } from '@isostride/core/edit';
import { readJson } from '@isostride/core/fs';
import type { MetricInfo } from '@isostride/core/kernel';
import { cached } from '@isostride/core/pipeline';
import { filterOf, runFilter, runId, runsOf, tool, two } from '../tool';
import { clock, csv, kept, localTime, metricText, paceOf, round } from '../words';
import { ToolError, type Workspace } from '../workspace';

const recommendationsOf = async (ws: Workspace): Promise<Recommendation[]> => (await readJson<{ recommendations: Recommendation[] }>(ws.folder, RECOMMENDATIONS_PATH))?.recommendations ?? [];
export const nameOf = (d: BlockDefinition) => segmentName(d);

const bounds = z.object({ min: z.number().nullable(), max: z.number().nullable() }).strict();
const kindOfLength = z.enum(['time', 'distance']).describe('time in seconds, distance in metres');
const stretch = z.discriminatedUnion('type', [
  z.object({ type: z.literal('run') }).strict().describe('each run whole'),
  z.object({ type: z.literal('lap'), planned: z.object({ kind: kindOfLength, target: z.number().positive(), tolerance: z.number().min(0).max(1).describe('0.05: within 5 %') }).strict().optional() }).strict().describe('each lap, or each of one length'),
  z.object({ type: z.literal('fastest'), kind: kindOfLength, target: z.number().positive(), effort: z.boolean().optional().describe('by effort pace, hills evened out') }).strict().describe('the fastest stretch of a length in each run'),
  z.object({ type: z.literal('steady'), minDuration: z.number().positive() }).strict().describe('the steady stretches of at least so many seconds'),
  z.object({ type: z.literal('span'), kind: kindOfLength, from: z.number().min(0), to: z.number().nullable() }).strict().describe('from here to there in each run (null: to its end)'),
  z.object({ type: z.literal('main') }).strict().describe('the main part of each workout'),
  z.object({ type: z.literal('pattern'), tolerance: z.number().min(0).max(1), laps: z.array(z.object({ kind: z.enum(['time', 'distance', 'free']), target: z.number().min(0), effort: z.boolean().describe('a hard lap, else a recovery') }).strict()).min(1).max(60) }).strict().describe('the workouts whose laps follow this order'),
]);
const measures = z.array(z.object({
  metric: z.string(), on: z.enum(['avg', 'median', 'min', 'max', 'every', 'total']).describe('every: each second of the stretch within it'), min: z.number().nullable(), max: z.number().nullable(),
}).strict()).max(12);

/** The rule of a segment as the tool was given it, over the one it had. */
async function ruleFrom(ws: Workspace, a: { stretch?: RuleShape; runs?: z.infer<typeof runFilter>; measures?: Conditions['measures']; in_run_time?: Conditions['inRunTime']; in_run_distance?: Conditions['inRunDistance']; start?: Conditions['start']; keep?: Rule['pick']; stat?: Rule['stat'] }, before: Rule | null): Promise<Rule> {
  const shape = a.stretch ?? before?.shape;
  if (!shape) throw new ToolError('A new segment takes a stretch, or like: a part of a run.');
  if (shape.type === 'span' && shape.to !== null && shape.to <= shape.from) throw new ToolError('The span ends before it begins.');
  if (shape.type === 'pattern' && !shape.laps.some((l) => l.effort)) throw new ToolError('A pattern needs a hard lap (effort: true).');
  const metrics = (await ws.metrics()).map((m) => m.key);
  const unknown = (a.measures ?? []).map((m) => m.metric).filter((k) => !metrics.includes(k) && !TOTALS.includes(k) && !blockMetricsOf(metrics).includes(k));
  if (unknown.length) throw new ToolError(`No metric ${unknown.join(', ')}: ${blockMetricsOf(metrics).join(', ')}.`);
  const base = before && (!a.stretch || a.stretch.type === before.shape.type) ? { ...before, shape } : ruleOf(shape);
  const c = base.conditions;
  const layout = base.runs.layout ? { layout: base.runs.layout } : {};
  return {
    ...base,
    runs: a.runs ? { ...filterOf(a.runs), ...layout } : base.runs,
    conditions: { ...c, measures: a.measures ?? c.measures, ...(a.in_run_time ? { inRunTime: a.in_run_time } : {}), ...(a.in_run_distance ? { inRunDistance: a.in_run_distance } : {}), start: a.start ?? c.start },
    pick: a.keep ?? base.pick, stat: a.stat ?? base.stat,
  };
}

/** A segment in words, with its efforts counted. */
function segmentRow(d: BlockDefinition, instances: BlockInstance[]) {
  const rule = asRule(d.params, d.tolerances);
  const mine = instances.filter((i) => i.definitionId === d.id);
  const taken = mine.filter((i) => i.status === 'accepted');
  return kept({
    id: d.id, name: nameOf(d), stretch: shapeName(rule.shape), rule: ruleName(rule), efforts: taken.length, runs: new Set(taken.map((i) => i.runId)).size,
    left_out: mine.length - taken.length || null, latest: taken.length ? localTime(taken.map((i) => i.runStart).sort().at(-1)!) : null,
  });
}
const effortRow = (metrics: string[], catalog: readonly MetricInfo[]) => (i: BlockInstance) => ({
  run: i.runId, start: localTime(i.runStart), from_s: round(i.start), to_s: round(i.end), distance_m: round(i.distance), time: clock(i.duration),
  ...Object.fromEntries(metrics.map((m) => [m, metricText(m, valueOf(i, m), catalog) ?? ''])), shoes: i.context.run.shoes ?? '', workout_type: i.context.run.workoutType ?? '',
});
const stretchRow = (s: SimilarStretch) => kept({ run: s.runId, start: localTime(s.runStart), title: s.title, from_s: round(s.from), to_s: round(s.to), distance_m: round(s.distance), pace: paceOf(s.pace), likeness_percent: s.score === undefined ? null : round(s.score * 100) });

/** The segments asked for with their efforts: those kept, and suggestions not answered yet. */
export async function segmentsOf(ws: Workspace, ids: string[]): Promise<{ def: BlockDefinition; efforts: BlockInstance[] }[]> {
  const [defs, recs, all] = await Promise.all([readDefinitions(ws.folder), recommendationsOf(ws), ws.keptInstances()]);
  const out: { def: BlockDefinition; efforts: BlockInstance[] }[] = [];
  for (const id of ids) {
    const own = defs.find((d) => d.id === id && d.status === 'active');
    const rec = recs.find((r) => r.id === id);
    if (own) out.push({ def: own, efforts: all.filter((i) => i.definitionId === id) });
    else if (rec) { const def = { ...fromRecommendation(rec, 'active'), id }; out.push({ def, efforts: await ws.instancesOf(def) }); }
    else throw new ToolError(`No segment ${id}: list_segments gives them.`);
  }
  return out;
}
/** The efforts of the runs a filter takes. */
export const within = (efforts: BlockInstance[], runs: Set<string>) => efforts.filter((i) => runs.has(i.runId));

export const segmentTools = [
  tool({
    name: 'list_segments', title: 'Segments', kind: 'read',
    description: 'The segments the runner keeps (the same part of each run: a route, the best 5 km, every lap of a workout), with how many efforts each has, and those IsoStride suggests from the runs. compare_segments follows their efforts over time.',
    input: {},
    run: async (ws) => {
      const [defs, recs, all] = await Promise.all([readDefinitions(ws.folder), recommendationsOf(ws), ws.keptInstances()]);
      const answered = new Set(defs.map((d) => d.id));
      return {
        segments: defs.filter((d) => d.status === 'active').map((d) => segmentRow(d, all)),
        suggested: recs.filter((r) => !answered.has(r.id)).map((r) => ({ id: r.id, name: segmentName(r), efforts: r.instances, runs: r.runs })),
      };
    },
  }),
  tool({
    name: 'get_segment', title: 'A segment and its efforts', kind: 'read',
    description: 'A segment\'s whole rule (as save_segment takes it) and every effort of it: its run, where in the run, and the metrics asked for. Also the efforts left out and why.',
    input: { segment: z.string(), metrics: z.array(z.string()).max(20).optional().describe('speed, effortPace and heartRate by default'), filter: runFilter.optional() },
    run: async (ws, a) => {
      const [{ def, efforts }] = await segmentsOf(ws, [a.segment]);
      const catalog = await ws.metrics();
      const runs = new Set(runsOf(await ws.runs(), filterOf(a.filter)).map((r) => r.id));
      const mine = within(efforts, runs).sort((x, y) => x.runStart.localeCompare(y.runStart) || x.start - y.start);
      const rule = asRule(def.params, def.tolerances);
      const held = blockKeysOf(catalog);
      const metrics = a.metrics ?? ['speed', 'effortPace', 'heartRate'].filter((m) => held.includes(m));
      const out = mine.filter((i) => i.status === 'rejected');
      // The points of a route are the runner's own streets: its length says enough here.
      const shape = rule.shape.type === 'route' ? { type: 'route', length_m: round(rule.shape.length) } : rule.shape.type === 'profile' ? { type: 'profile', distance_m: round(rule.shape.key.distance), pace: paceOf(rule.shape.key.pace) } : rule.shape;
      return kept({
        id: def.id, name: nameOf(def), rule: ruleName(rule), stretch: shape, runs: predicates(rule.runs).length || rule.runs.dateFrom || rule.runs.dateTo ? { from: rule.runs.dateFrom, to: rule.runs.dateTo, by: rule.runs.by } : null,
        measures: rule.conditions.measures, in_run_time: rule.conditions.inRunTime, in_run_distance: rule.conditions.inRunDistance, start: rule.conditions.start, keep: rule.pick,
        efforts: csv(mine.filter((i) => i.status === 'accepted').map(effortRow(metrics, catalog))),
        left_out: out.length ? { efforts: out.length, why: reasonSummary(out.map((instance) => ({ instance, reasons: instance.reasons }))) } : null,
      });
    },
  }),
  tool({
    name: 'save_segment', title: 'Make or change a segment', kind: 'change',
    description: 'Keeps a segment and finds its efforts in every run. Give a stretch (each run, lap, the fastest 5 km, a steady stretch…) with conditions, or like: a part of one run, taken as the same route or the same terrain and pace anywhere. With an id, changes the segment kept: what is left out stays. preview: true only says which efforts it would find.',
    input: {
      id: z.string().optional().describe('the segment to change'),
      name: z.string().trim().max(90).optional().describe('made from its rule when left out'),
      stretch: stretch.optional(),
      like: z.object({ run: runId, from_s: z.number().min(0), to_s: z.number().positive(), as: z.enum(['route', 'profile']) }).strict().optional().describe('a part of a run instead of a stretch: find_similar shows what it finds'),
      runs: runFilter.optional().describe('only these runs'),
      measures: measures.optional().describe('conditions on the metrics of the stretch: {"metric":"heartRate","on":"avg","min":140,"max":150}; speed and effortPace in s/km; duration (s) and distance (m) with on: total'),
      in_run_time: bounds.optional().describe('where in the run, s from its start'),
      in_run_distance: bounds.optional().describe('where in the run, m from its start'),
      start: z.enum(['any', 'standing', 'flying']).optional(),
      keep: z.enum(['best', 'all']).optional().describe('of each run the best stretch, or every one'),
      stat: z.enum(['avg', 'median', 'min', 'max']).optional().describe('what each effort\'s value of a metric is'),
      preview: z.boolean().optional(),
    },
    run: async (ws, a) => {
      const defs = await ws.read(() => readDefinitions(ws.folder));
      const before = a.id ? defs.find((d) => d.id === a.id && d.status === 'active') : undefined;
      if (a.id && !before) throw new ToolError(`No segment ${a.id}: list_segments gives them.`);
      if (a.like && a.stretch) throw new ToolError('Give a stretch or like, not both.');
      const made = await ws.read(async (): Promise<BlockDefinition> => {
        if (a.like) {
          await ws.run(a.like.run);
          const q = { runId: a.like.run, from: a.like.from_s, to: a.like.to_s };
          const r = (await cached(ws.folder, 'similar', JSON.stringify(q), () => similarOf(ws.folder, q))).value;
          const fresh = a.like.as === 'route' ? (r.track.length ? { ...definitionFromRoute(r.track, r.key?.pace ?? null), name: similarName('route', r.reference) } : null) : r.key ? { ...definitionFromProfile(r.key), name: similarName('profile', r.reference) } : null;
          if (!fresh) throw new ToolError(r.why ?? `This part of the run gives no ${a.like.as}.`);
          const conditioned = { ...fresh, params: { type: 'rule' as const, ...(await ruleFrom(ws, a, asRule(fresh.params, fresh.tolerances))) } };
          return { ...conditioned, ...(before ? { id: before.id, createdAt: before.createdAt } : {}), name: a.name || fresh.name };
        }
        if (before) return { ...asRuleDefinition(before), name: a.name ?? before.name, params: { type: 'rule', ...(await ruleFrom(ws, a, asRule(before.params, before.tolerances))) } };
        const rule = await ruleFrom(ws, a, null);
        return { ...definitionFromRule(a.name || ruleName(rule, SAVED_WORDS), rule), tolerances: { ...RULE_TOLERANCES } };
      });
      if (a.preview) return ws.read(async () => ({ preview: true, ...segmentRow(made, await ws.instancesOf(made)) }));
      const done = await ws.change('save_segment', async (folder) => {
        await changeDefinitions(folder, (all) => (before ? all.map((d) => (d.id === made.id ? made : d)) : [...all, made]));
        return { summary: `Segment ${before ? 'changed' : 'added'}: ${nameOf(made)}`, refresh: 'blocks' };
      });
      return { ...done, segment: segmentRow(made, await ws.read(() => ws.keptInstances())) };
    },
  }),
  tool({
    name: 'delete_segment', title: 'Delete a segment', kind: 'destructive',
    description: 'Takes a segment off the list, its efforts with it; the runs stay. A suggestion it came from is offered again.',
    input: { segment: z.string() },
    run: (ws, a) => ws.change('delete_segment', async (folder) => {
      const found = (await readDefinitions(folder)).find((d) => d.id === a.segment && d.status === 'active');
      if (!found) throw new ToolError(`No segment ${a.segment}: list_segments gives them.`);
      await changeDefinitions(folder, (all) => all.filter((d) => d.id !== found.id));
      return { summary: `Segment deleted: ${nameOf(found)}`, refresh: 'blocks' };
    }),
  }),
  tool({
    name: 'answer_suggestion', title: 'Keep or dismiss a suggested segment', kind: 'change',
    description: 'Keeps a segment IsoStride suggested, or dismisses it so that it is not suggested again.',
    input: { suggestion: z.string().describe('its id, from list_segments'), answer: z.enum(['keep', 'dismiss']) },
    run: (ws, a) => ws.change('answer_suggestion', async (folder) => {
      const rec = (await recommendationsOf(ws)).find((r) => r.id === a.suggestion);
      if (!rec || (await readDefinitions(folder)).some((d) => d.id === a.suggestion)) throw new ToolError(`No suggestion ${a.suggestion}: list_segments gives them.`);
      const def = fromRecommendation(rec, a.answer === 'keep' ? 'active' : 'rejected');
      await changeDefinitions(folder, (all) => [...all, def]);
      return { summary: `Suggestion ${a.answer === 'keep' ? 'kept' : 'dismissed'}: ${segmentName(rec)}`, refresh: 'blocks', result: a.answer === 'keep' ? { segment: def.id } : undefined };
    }),
  }),
  tool({
    name: 'find_similar', title: 'Find similar stretches', kind: 'read',
    description: 'Takes a part of a run and finds the same in the others: the same route, and stretches of the same length, terrain and pace anywhere. save_segment with like keeps either.',
    input: { run: runId, from_s: z.number().min(0), to_s: z.number().positive(), limit: z.number().int().min(1).max(500).optional().describe('of each list: 50 by default') },
    run: async (ws, a) => {
      await ws.run(a.run);
      if (a.to_s <= a.from_s) throw new ToolError('The part ends before it begins.');
      const q = { runId: a.run, from: a.from_s, to: a.to_s };
      const r = (await cached(ws.folder, 'similar', JSON.stringify(q), () => similarOf(ws.folder, q))).value;
      const n = a.limit ?? 50;
      return kept({
        part: r.reference ? stretchRow(r.reference) : null, why_none: r.why,
        same_route: r.route.slice(0, n).map(stretchRow), same_route_found: r.route.length, same_profile: r.profile.slice(0, n).map(stretchRow), same_profile_found: r.profile.length,
      });
    },
  }),
  tool({
    name: 'compare_segments', title: 'Segments over time', kind: 'read',
    description: `How the efforts of up to 4 segments changed over time, metric by metric: the change of the fitted line, its interval and whether it stands out of the noise (from ${MIN_TREND_INSTANCES} runs on; below it there is no verdict, say so). A device's series is its own. The pace's share is taken out of the metric, so that a faster effort does not read as a change of form; evened: false leaves it in.`,
    input: {
      segments: z.array(z.string()).min(1).max(4), metrics: z.array(z.string()).max(12).optional().describe('left out: every metric recorded, in short'),
      filter: runFilter.optional(), evened: z.boolean().optional().describe('true by default, as in the app'),
    },
    run: async (ws, a) => {
      const catalog = await ws.metrics();
      const evened = a.evened ?? true;
      const runs = new Set(runsOf(await ws.runs(), filterOf(a.filter)).map((r) => r.id));
      const held = blockKeysOf(catalog);
      const unknown = (a.metrics ?? []).filter((m) => !held.includes(m));
      if (unknown.length) throw new ToolError(`No metric ${unknown.join(', ')}: ${held.join(', ')}.`);
      const directions = (await ws.settings()).directions;
      return (await segmentsOf(ws, a.segments)).map(({ def, efforts }) => {
        const mine = within(efforts, runs);
        const of = { id: def.id, name: nameOf(def), efforts: mine.filter((i) => i.status === 'accepted').length };
        if (!a.metrics) {
          return { ...of, by_metric: csv(changesByMetric(mine, def.id, held, evened).filter((c) => c.n > 0).map((c) => ({ metric: c.metric, efforts: c.n, at_first: metricText(c.metric, c.start, catalog) ?? '', change: round(c.change, 2) ?? '', noise: round(c.noise, 2) ?? '', verdict: c.verdict ?? 'too few runs' }))) };
        }
        return {
          ...of, metrics: a.metrics.map((m) => {
            const w = wordsOf(m, catalog, directions);
            const r = computeTrend(mine, def.id, m, {}, evened);
            return { metric: m, name: w.name, unit: w.unit, series: r.series.map((s) => { const d = describeTrend(s, m, (v) => metricText(m, v, catalog) ?? '', w); return kept({ measured_by: s.source, runs: s.runs, says: d.headline, in_full: d.sentence, change: round(s.fit?.change, 2), interval_95: s.fit?.ci.map((v) => round(v, 2)), points: csv(s.points.map((p) => ({ start: localTime(p.date), run: p.instance.runId, value: round(evened ? p.corrected : p.raw, 2) }))) }); }) };
          }),
        };
      });
    },
  }),
  tool({
    name: 'compare_groups', title: 'A against B', kind: 'read',
    description: `Two groups of a segment's efforts set against each other: one pair of shoes against another, warm days against cool ones, before against after. Each group is a filter of the runs. The difference has an interval and a verdict from ${MIN_AB_INSTANCES} runs on each side; the warnings say what else differs between the groups.`,
    input: {
      segment: z.string(), a: runFilter, b: runFilter, names: two(z.string()).optional().describe('what to call them'),
      metrics: z.array(z.string()).max(12).optional().describe('the first with enough efforts by default'), evened: z.boolean().optional().describe('the pace\'s share taken out: true by default, as in compare_segments'),
    },
    run: async (ws, a) => {
      const catalog = await ws.metrics();
      const [{ def, efforts }] = await segmentsOf(ws, [a.segment]);
      const runs = await ws.runs();
      const [inA, inB] = [a.a, a.b].map((f) => new Set(runsOf(runs, filterOf(f)).map((r) => r.id)));
      const both = [...inA].filter((id) => inB.has(id));
      const held = blockKeysOf(catalog);
      const unknown = (a.metrics ?? []).filter((m) => !held.includes(m));
      if (unknown.length) throw new ToolError(`No metric ${unknown.join(', ')}: ${held.join(', ')}.`);
      const metrics = a.metrics ?? [firstUsableMetric(efforts, def.id, ['effortPace', 'speed', 'heartRate', ...held].filter((m) => held.includes(m)))];
      const directions = (await ws.settings()).directions;
      return kept({
        segment: nameOf(def), runs_in_both_groups_left_out: both.length || null,
        metrics: metrics.map((m) => {
          const w = wordsOf(m, catalog, directions);
          const r = computeAb(efforts, def.id, m, (i) => (inA.has(i.runId) === inB.has(i.runId) ? null : inA.has(i.runId) ? 'A' : 'B'), a.names ?? ['A', 'B'], {}, a.evened);
          const d = describeAb(r, m, MIN_AB_INSTANCES, w);
          const side = (g: typeof r.a) => ({ name: g.label, runs: g.runs, efforts: g.points.length, mean: metricText(m, g.mean, catalog) });
          return kept({ metric: m, name: w.name, a: side(r.a), b: side(r.b), says: d.headline, in_full: d.sentence, difference: round(r.difference, 2), interval_95: r.ci?.map((v) => round(v, 2)), verdict: r.verdict ?? 'too few runs for one', warnings: r.warnings });
        }),
      });
    },
  }),
];
