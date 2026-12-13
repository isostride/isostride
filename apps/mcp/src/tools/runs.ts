import { z } from 'zod';
import { levelledRun, rangeStats, secondsOf, selectionOf, zoneShares, rangeMetricsOf } from '@isostride/core/blocks';
import { readNewRuns, markRunsSeen, readRunFile } from '@isostride/core/fs';
import { NO_FOOT_POD, isBuiltInKind, readGear, readRunTags, tagKindsOf, withTagValue, writeRunTags, type RunTag } from '@isostride/core/gear';
import { isPace, metricInfo, metricSeries, secondsPerKm, type RunFile } from '@isostride/core/kernel';
import { criticalSeries, reserveBalance } from '@isostride/core/load';
import { NO_SEARCH, matchesSearch } from '@isostride/core/log';
import { plannedRun } from '@isostride/core/planner';
import { valuesOn, zoneOf, zoneRanges } from '@isostride/core/settings';
import { filterOf, runFilter, runId, runsOf, tool } from '../tool';
import { clock, csv, kept, metricText, paceOf, rangeRow, round, runRow } from '../words';
import { ToolError, dayOfRun, type Workspace } from '../workspace';

/** A run's file, its paces levelled to its distance as the Run screen takes them. */
export async function fileOf(ws: Workspace, id: string): Promise<RunFile> {
  await ws.run(id);
  const f = await readRunFile(ws.folder, id);
  if (!f) throw new ToolError(`The run ${id} has no file in .isostride: recompute builds it again from the FIT files.`);
  return levelledRun(f);
}
export const lengthOf = (run: RunFile) => run.samples.t[run.samples.t.length - 1] ?? run.duration;

/** The stretches of a kilometre each, from the samples' distance. */
function kilometres(run: RunFile): { from: number; to: number }[] {
  const { t, distance } = run.samples;
  const out: { from: number; to: number }[] = [];
  let from = 0;
  let next = 1000;
  for (let i = 0; i < t.length; i++) {
    const d = distance[i];
    if (d === null || d < next) continue;
    out.push({ from, to: t[i] });
    from = t[i];
    next += 1000;
  }
  return out;
}

const part = (run: RunFile, from: number, to: number) => {
  const s = rangeStats(run, from, to);
  return kept({ from: clock(from), distance_km: round((s.distance ?? 0) / 1000, 2), time: clock(s.moving), pace: s.distance ? paceOf(s.moving / (s.distance / 1000)) : null, heart_rate: round(s.metrics.heartRate?.avg), cadence: round(s.metrics.cadence?.avg), power: round(s.metrics.power?.avg), ascent_m: round(s.ascent) });
};

export const runTools = [
  tool({
    name: 'search_runs', title: 'Search runs', kind: 'read',
    description: 'The runs, newest first, each with its id, distance, time, pace, heart rate, load and tags. Narrow them by text (title, tags, shoes, note), distance, dates and any dimension.',
    input: {
      text: z.string().optional().describe('words in the title, tags, shoes or note'),
      filter: runFilter.optional(),
      min_km: z.number().optional(), max_km: z.number().optional(),
      only_new: z.boolean().optional().describe('the runs imported and not opened yet'),
      order: z.enum(['newest', 'oldest', 'longest', 'fastest']).optional(),
      limit: z.number().int().min(1).max(500).optional().describe('20 by default'),
      offset: z.number().int().min(0).optional(),
    },
    run: async (ws, a) => {
      const search = { ...NO_SEARCH, text: a.text ?? '', minKm: a.min_km ?? null, maxKm: a.max_km ?? null };
      const fresh = a.only_new ? new Set(await readNewRuns(ws.folder)) : null;
      const found = runsOf(await ws.runs(), filterOf(a.filter)).filter((r) => matchesSearch(r, search) && (!fresh || fresh.has(r.id)));
      const by = { newest: (x: typeof found[0], y: typeof found[0]) => y.startTime.localeCompare(x.startTime), oldest: (x: typeof found[0], y: typeof found[0]) => x.startTime.localeCompare(y.startTime), longest: (x: typeof found[0], y: typeof found[0]) => y.distance - x.distance, fastest: (x: typeof found[0], y: typeof found[0]) => y.avgSpeed - x.avgSpeed };
      found.sort(by[a.order ?? 'newest']);
      const at = a.offset ?? 0;
      return { found: found.length, total_km: round(found.reduce((s, r) => s + r.distance, 0) / 1000, 1), runs: found.slice(at, at + (a.limit ?? 20)).map(runRow) };
    },
  }),
  tool({
    name: 'get_run', title: 'A run', kind: 'read',
    description: 'One run in full: its figures and context, its laps and kilometres, the share of time in each zone, how it held the workout planned, and its D′ or W′ balance. Give from_s and to_s for the statistics of a part of it. view_run looks further in: the laps in any metric, distributions, one metric against another, the moments at given values.',
    input: {
      id: runId,
      from_s: z.number().min(0).optional().describe('the start of a part, seconds from the run\'s start'), to_s: z.number().min(0).optional().describe('its end'),
    },
    run: async (ws, a) => {
      const row = await ws.run(a.id);
      const run = await fileOf(ws, a.id);
      const end = lengthOf(run);
      const [from, to] = [a.from_s ?? 0, Math.min(a.to_s ?? end, end)];
      if (from >= to) throw new ToolError(`The part ends before it starts: the run is ${Math.round(end)} s long.`);
      const whole = from <= 0 && to >= end;
      const settings = await ws.settings();
      const zones = valuesOn(settings, dayOfRun(row)).zones;
      const shares = Object.fromEntries(Object.entries(zones).flatMap(([metric, bounds]) => {
        const s = rangeMetricsOf(run).includes(metric) ? zoneShares(run, metric, bounds.length + 1, (v) => zoneOf(metric, bounds, v), from, to) : null;
        if (!s) return [];
        const ranges = zoneRanges(metric, bounds);
        return [[metric, s.map((v, i) => `Z${i + 1} (${[ranges[i].lo, ranges[i].hi].map((x) => (x === null ? '' : metricText(metric, x, run.metrics))).join('–')}): ${Math.round(v * 100)} %`)]];
      }));
      const stats = rangeRow(selectionOf(run, secondsOf(run), from, to), run.metrics);
      if (!whole) return { run: runRow(row), part: { ...stats, time_in_zones: shares } };
      const [planned, summaries, index] = [await plannedRun(ws.folder, run, { runs: await ws.runs() } as never, settings), await ws.summaries(), await ws.runs()];
      const effort = metricSeries(run.samples, 'effortPace');
      const pace = effort.some((v) => v !== null && v > 0) ? effort : metricSeries(run.samples, 'speed');
      const balance = (metric: 'speed' | 'power') => {
        const c = criticalSeries(index, summaries, metric, true)[run.id];
        const series = metric === 'speed' ? pace : metricSeries(run.samples, 'power');
        if (!c || !series.some((v) => v !== null && v > 0)) return null;
        const b = reserveBalance(run.samples.t, series, c.rate, c.reserve);
        return b.low ? { critical: metric === 'speed' ? paceOf(1000 / c.rate) : `${round(c.rate)} W`, reserve: metric === 'speed' ? `${round(c.reserve)} m` : `${round(c.reserve / 1000, 1)} kJ`, lowest_percent: round(b.low.share * 100) } : null;
      };
      return kept({
        run: { ...runRow(row), watch: row.device, heart_rate_from: row.heartRateSource, foot_pod: row.footPod ?? undefined },
        figures: stats, time_in_zones: shares,
        planned: planned && kept({ workout: planned.name, laps_follow_it: planned.follows, steps: planned.steps.map((s) => kept({ step: s.label, held: s.held, why: s.why })) }),
        balance: kept({ d_prime: balance('speed'), w_prime: balance('power') }),
        laps: run.laps.length > 1 ? run.laps.map((l, i) => ({ lap: i + 1, ...part(run, l.start, l.end) })) : null,
        kilometres: kilometres(run).map((k, i) => ({ km: i + 1, ...part(run, k.from, k.to) })),
        metrics_recorded: run.metrics.map((m) => m.key),
      });
    },
  }),
  tool({
    name: 'get_run_series', title: 'A run second by second', kind: 'read',
    description: 'The course of a run\'s metrics as CSV: each metric averaged over equal steps of time, with the distance. Paces in s/km.',
    input: {
      id: runId,
      metrics: z.array(z.string()).min(1).optional().describe('their keys (get_run: metrics_recorded); the pace and the heart rate by default'),
      from_s: z.number().min(0).optional(), to_s: z.number().min(0).optional(),
      step_s: z.number().int().min(1).optional().describe('seconds a row; by default as many as give 200 rows'),
      position: z.boolean().optional().describe('latitude and longitude too'),
    },
    run: async (ws, a) => {
      const run = await fileOf(ws, a.id);
      const wanted = a.metrics ?? ['speed', 'heartRate'].filter((m) => run.samples.values[m]);
      const missing = wanted.filter((m) => !run.samples.values[m]);
      if (missing.length) throw new ToolError(`Not recorded in this run: ${missing.join(', ')}. It has ${Object.keys(run.samples.values).join(', ')}.`);
      const { t } = run.samples;
      const [from, to] = [a.from_s ?? 0, Math.min(a.to_s ?? Infinity, lengthOf(run))];
      const step = a.step_s ?? Math.max(1, Math.ceil((to - from) / 200));
      if ((to - from) / step > 5000) throw new ToolError('Over 5000 rows: take a longer step or a shorter part.');
      const rows: Record<string, unknown>[] = [];
      for (let at = from, i = 0; at <= to; at += step) {
        while (i < t.length && t[i] < at) i++;
        const idx: number[] = [];
        for (let j = i; j < t.length && t[j] < at + step; j++) idx.push(j);
        if (!idx.length) continue;
        const mean = (series: (number | null)[]) => { const v = idx.map((j) => series[j]).filter((x): x is number => x !== null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
        rows.push({
          t_s: round(at), distance_m: round(run.samples.distance[idx[0]]),
          ...Object.fromEntries(wanted.map((m) => { const v = mean(metricSeries(run.samples, m)); return [m, isPace(m, run.metrics) ? (v && v > 0.5 ? round(secondsPerKm(v)) : null) : round(v, 2)]; })),
          ...(a.position ? { lat: round(run.samples.lat[idx[0]], 6), lon: round(run.samples.lon[idx[0]], 6) } : {}),
        });
      }
      return `${wanted.map((m) => `${m}: ${metricInfo(m, run.metrics).name}, ${isPace(m, run.metrics) ? 's/km' : metricInfo(m, run.metrics).unit}`).join('; ')}\n${csv(rows)}`;
    },
  }),
  tool({
    name: 'tag_runs', title: 'Tag runs', kind: 'change',
    description: 'Sets what the runner says of one run or several: title, workout type, form focus, the runner\'s own kinds of tag, note, shoes, foot pod. A field left out stays; null clears it. The loads, statistics and segments follow.',
    input: {
      ids: z.array(runId).min(1).max(200),
      title: z.string().max(200).nullable().optional(),
      workout_type: z.string().nullable().optional().describe('a value of the dictionary (get_settings: tags); a new one is added to it'),
      form_focus: z.string().nullable().optional(),
      tags: z.record(z.string(), z.string().nullable()).optional().describe('a value of each of the runner\'s own kinds, by the kind\'s id or name'),
      note: z.string().max(4000).nullable().optional(),
      shoes: z.string().nullable().optional().describe('the id or name of a pair of the gear; null: those of the date'),
      foot_pod: z.string().nullable().optional().describe('the id or name of a foot pod, "none" for the watch\'s own speed; null: the one of the date'),
    },
    run: (ws, a) => ws.change('tag_runs', async (folder) => {
      const runs = new Set((await ws.runs()).map((r) => r.id));
      const unknown = a.ids.filter((id) => !runs.has(id));
      if (unknown.length) throw new ToolError(`No run ${unknown.join(', ')}.`);
      const gear = await readGear(folder);
      const gearOf = (type: 'shoes' | 'footPod', name: string) => {
        const g = gear.find((x) => x.type === type && (x.id === name || x.name.toLowerCase() === name.toLowerCase()));
        if (!g) throw new ToolError(`No ${type === 'shoes' ? 'shoes' : 'foot pod'} "${name}" in the gear: ${gear.filter((x) => x.type === type).map((x) => x.name).join(', ') || 'none'}.`);
        return g.id;
      };
      let file = await readRunTags(folder);
      const kinds = tagKindsOf(file.dictionary);
      const values: [string, string | null][] = [];
      if (a.workout_type !== undefined) values.push(['workoutType', a.workout_type]);
      if (a.form_focus !== undefined) values.push(['techniqueCue', a.form_focus]);
      for (const [k, v] of Object.entries(a.tags ?? {})) {
        const kind = kinds.find((x) => x.id === k || (x.own ?? x.name).toLowerCase() === k.toLowerCase());
        if (!kind) throw new ToolError(`No kind of tag "${k}": ${kinds.map((x) => x.own ?? x.name).join(', ')}. edit_tags adds one.`);
        values.push([kind.id, v]);
      }
      // A value not in the dictionary is added to it, so the app offers it too.
      const added: string[] = [];
      for (const [k, v] of values) {
        const kind = kinds.find((x) => x.id === k)!;
        if (v && !kind.values.includes(v)) {
          added.push(v);
          const list = [...kind.values, v];
          file = { ...file, dictionary: isBuiltInKind(k) ? { ...file.dictionary, [k === 'workoutType' ? 'workoutTypes' : 'techniqueCues']: list } : { ...file.dictionary, kinds: file.dictionary.kinds?.map((x) => (x.id === k ? { ...x, values: list } : x)) } };
        }
      }
      const shoes = a.shoes ? gearOf('shoes', a.shoes) : a.shoes;
      const pod = a.foot_pod && a.foot_pod !== NO_FOOT_POD ? gearOf('footPod', a.foot_pod) : a.foot_pod;
      const tags = { ...file.tags };
      for (const id of a.ids) {
        let tag: RunTag = { ...tags[id] };
        for (const [k, v] of values) tag = withTagValue(tag, k, v ?? undefined);
        if (a.title !== undefined) tag.title = a.title?.trim() || undefined;
        if (a.note !== undefined) tag.note = a.note?.trim() || undefined;
        if (shoes !== undefined) tag.shoesOverride = shoes ?? undefined;
        if (pod !== undefined) tag.footPodOverride = pod ?? undefined;
        tags[id] = tag;
      }
      await writeRunTags(folder, { ...file, tags });
      return { summary: `Tagged ${a.ids.length === 1 ? `the run ${a.ids[0]}` : `${a.ids.length} runs`}${added.length ? `; new in the dictionary: ${added.join(', ')}` : ''}`, refresh: 'context' };
    }),
  }),
  tool({
    name: 'mark_runs_seen', title: 'Mark new runs as seen', kind: 'change',
    description: 'Takes the New mark off the runs imported lately, as opening them in the app does.',
    input: { ids: z.array(runId).optional().describe('all of them when left out') },
    run: (ws, a) => ws.job(async () => { await markRunsSeen(ws.folder, a.ids ?? 'all'); return { done: a.ids ? `Marked as seen: ${a.ids.join(', ')}` : 'All runs marked as seen' }; }),
  }),
];
