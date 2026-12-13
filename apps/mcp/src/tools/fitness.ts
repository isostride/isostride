import { z } from 'zod';
import { curvesOf, type CurvePoint } from '@isostride/core/curve';
import {
  HR_VO2_MEDIAN_DAYS, MARKER_DAYS, WHATIF_MAX_PERCENT, WHATIF_WEEKS, autoMaxHr, bestEfforts, curveWhatIf, efficiencyRuns, hrVo2Runs, intensityShares, loadWhatIf, markersOverTime, performanceReport,
  performancesFor, responseWhatIf, seilerByWeek, vdotOverTime, weekOf, weeklyLoad, weeksUpTo, zonesByWeek, type BestEffort, type CurveState, type Range,
} from '@isostride/core/load';
import { cached } from '@isostride/core/pipeline';
import { HR_SPEED_DAYS, hrSpeedSeries, lthrOf, todayDay } from '@isostride/core/plan';
import { CURVE_MODELS, LOAD_MODELS, addDays, valuesAtOf } from '@isostride/core/settings';
import { filterOf, runFilter, runsOf, tool } from '../tool';
import { clock, csv, formRow, kept, localTime, paceOf, paceOfSpeed, round } from '../words';
import { ToolError, dayOfRun, type Workspace } from '../workspace';

/** What every model is computed from, read once, as the app's Performance screen reads it. */
async function performance(ws: Workspace) {
  const today = todayDay();
  const summaries = await ws.summaries();
  const [rows, settings] = [await ws.runs(), await ws.settings()];
  if (!rows.length) throw new ToolError('No runs in this folder yet: import_runs reads its FIT files.');
  const days = await ws.formDays(settings);
  const at = valuesAtOf(settings);
  const report = performanceReport({ rows, summaries, performance: settings.performance, hrZones: settings.zones.heartRate ?? [], zonesOwn: !settings.defaults, days, today, at });
  return { today, rows, summaries, settings, days, at, report };
}

const rangeText = (r: Range | null, show: (v: number) => string | number | null) => (r ? { value: show(r.value), likely_from: show(r.low), likely_to: show(r.high) } : null);
/** A range of a speed reads as paces, the slower end first. */
const paceRange = (r: Range | null) => (r ? { pace: paceOfSpeed(r.value), likely_from: paceOfSpeed(r.low), likely_to: paceOfSpeed(r.high) } : null);
const distanceName = (m: number) => (m === 21097.5 || m === 21098 ? 'half marathon' : m === 42195 ? 'marathon' : `${round(m / 1000, 2)} km`);
const effortRow = (kind: 'speed' | 'power') => (e: BestEffort | null) => (e ? kept({
  length: clock(e.duration), ...(kind === 'speed' ? { pace: paceOfSpeed(e.value), distance_m: round(e.value * e.duration) } : { power_w: round(e.value) }),
  effort: e.effort, heart_rate: round(e.hr), run: e.runId, day: localTime(e.startTime).slice(0, 10), from_s: round(e.at?.[0]), to_s: round(e.at?.[1]),
}) : null);
const some = <T,>(xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null);

const SECTIONS = ['models', 'form', 'weeks', 'intensity', 'markers', 'efforts', 'efficiency', 'pace_at_hr', 'vo2max'] as const;

/** The lengths of an effort asked about: "20:00@4:05" or "5km@20:30" as the app's link holds them. */
const effort = z.object({ minutes: z.number().positive().max(240).optional(), distance_m: z.number().positive().max(50_000).optional(), pace_s_per_km: z.number().min(120).max(900).optional() });

export const fitnessTools = [
  tool({
    name: 'get_fitness', title: 'Fitness and the performance models', kind: 'read',
    description: `What the models say now: fitness, fatigue and form, the load of the weeks, intensity shares, critical speed and power, race predictions, VDOT, VO2max, efficiency, with how far each can be trusted and why. Say the trust when you say the number. "sections" adds the detail behind it: models (every model with its assumptions checked), form (day by day), weeks (load, ramp, monotony), intensity (time by zone), markers (critical speed, power and predictions over the weeks), efforts (the best efforts of ${MARKER_DAYS} days), efficiency, pace_at_hr, vo2max.`,
    input: {
      sections: z.array(z.enum(SECTIONS)).optional(),
      weeks: z.number().int().min(1).max(520).optional().describe('how far back the sections go: 12 by default'),
      heart_rate: z.number().int().min(80).max(220).optional().describe('for pace_at_hr: the heart rate asked about; the lactate threshold\'s 85 % by default'),
    },
    run: async (ws, a) => {
      const { today, rows, summaries, settings, days, at, report: { now, models } } = await performance(ws);
      const weeks = a.weeks ?? 12;
      const from = addDays(weekOf(today), -7 * (weeks - 1));
      const want = new Set(a.sections ?? []);
      const p = settings.performance;
      const trust = (key: string) => models.find((m) => m.key === key)?.trust;
      const out: Record<string, unknown> = {
        now: kept({
          trust_words: 'ok: every assumption that can be checked holds; rough: some are in doubt; no: some do not hold; nodata: nothing to compute it from',
          load_model: `${LOAD_MODELS.find((m) => m.key === p.load)?.name} (${now.loadUnit})`,
          form: now.day ? { ...formRow(now.day), trust: trust('form') } : null,
          this_week: now.week ? kept({ load: round(now.week.load), change_of_fitness: round(now.week.ramp, 1), monotony: round(now.week.monotony, 2), strain: round(now.week.strain) }) : null,
          intensity: now.shares.seconds ? { low_percent: round(now.shares.low * 100), moderate_percent: round(now.shares.moderate * 100), high_percent: round(now.shares.high * 100), trust: trust('intensity') } : null,
          critical_speed: now.ranges.cs ? { ...paceRange(now.ranges.cs), d_prime_m: rangeText(now.ranges.dPrime, (v) => round(v)), trust: trust('cs') } : null,
          critical_power_w: now.ranges.cp ? { ...rangeText(now.ranges.cp, (v) => round(v)), w_prime_j: rangeText(now.ranges.wPrime, (v) => round(v)), trust: trust('cp') } : null,
          race_predictions: now.ranges.predictions.some((x) => x.range) ? { by: CURVE_MODELS.find((m) => m.key === p.curve)?.name, trust: trust('predictions'), times: now.ranges.predictions.map((x) => ({ distance: distanceName(x.distance), ...rangeText(x.range, clock) })) } : null,
          vdot: now.vdot === null ? null : { value: round(now.vdot, 1), trust: trust('vdot') },
          vo2max_from_heart_rate: now.vo2hr === null ? null : { value: round(now.vo2hr, 1), trust: trust('vo2hr') },
          vo2max_from_resting_hr: now.uth === null ? null : { value: round(now.uth, 1), trust: trust('uth') },
          efficiency_m_per_beat: now.ef === null ? null : { value: round(now.ef, 3), trust: trust('ef') },
          hr_drift_of_long_runs_percent: now.decoupling === null ? null : { value: round(now.decoupling, 1), trust: trust('decoupling') },
          resting_hr: now.restHr, max_hr: now.maxHr,
        }),
      };
      if (want.has('models')) out.models = models.map((m) => kept({ key: m.key, name: m.name, tells: m.tells, method: m.method, rests_on: [...m.inputs, ...m.parents], trust: m.trust, held_back_by: m.trust === m.own ? null : m.cappedBy, assumptions: m.checks.map((c) => `${c.status}: ${c.label}. ${c.detail}`) }));
      if (want.has('form')) out.form = csv(days.filter((d) => d.date >= from).map((d) => formRow(d)!));
      if (want.has('weeks')) out.weeks = csv(weeksUpTo(weeklyLoad(days), today, weeks).map((w) => ({ week_from: w.start, load: round(w.load), change_of_fitness: round(w.ramp, 1), monotony: round(w.monotony, 2), strain: round(w.strain) })));
      if (want.has('intensity')) {
        const maxHr = now.maxHr;
        const bands = weeksUpTo(seilerByWeek(rows, summaries, maxHr, (t) => at(t).maxHr ?? maxHr), today, weeks);
        const zones = weeksUpTo(zonesByWeek(rows, summaries, settings.zones.heartRate ?? [], (t) => at(t).zones.heartRate ?? []), today, weeks);
        const all = intensityShares(bands);
        out.intensity = {
          over_these_weeks: { low_percent: round(all.low * 100), moderate_percent: round(all.moderate * 100), high_percent: round(all.high * 100) },
          minutes_low_moderate_high: csv(bands.map((w) => ({ week_from: w.start, low: round(w.seconds[0] / 60), moderate: round(w.seconds[1] / 60), high: round(w.seconds[2] / 60) }))),
          minutes_by_heart_rate_zone: csv(zones.map((w) => ({ week_from: w.start, ...Object.fromEntries(w.seconds.map((s, i) => [`z${i + 1}`, round(s / 60)])) }))),
        };
      }
      if (want.has('markers')) {
        const marks = markersOverTime(rows, summaries, today, p.curve).filter((w) => w.end >= from);
        const vdots = new Map(vdotOverTime(marks).map((v) => [v.end, v.vdot]));
        out.markers = csv(marks.map((m) => ({
          week_to: m.end, critical_speed: paceOfSpeed(m.cs), d_prime_m: round(m.dPrime), critical_power_w: round(m.cp), w_prime_j: round(m.wPrime), vdot: round(vdots.get(m.end), 1),
          ...Object.fromEntries(m.predictions.map((x) => [distanceName(x.distance), clock(x.seconds)])),
        })));
      }
      if (want.has('efforts')) {
        const of = (kind: 'speed' | 'power') => (a.weeks ? bestEfforts(rows, summaries, kind, now.maxHr, today, weeks * 7) : kind === 'speed' ? now.efforts : now.powerEfforts);
        out.efforts = kept({ pace: some(of('speed').map(effortRow('speed'))), power: some(of('power').map(effortRow('power'))) });
      }
      if (want.has('efficiency')) out.efficiency = csv(efficiencyRuns(rows, summaries, now.maxHr, (t) => at(t).maxHr ?? now.maxHr).filter((r) => dayOfRun(r) >= from).map((r) => ({ day: dayOfRun(r), run: r.runId, m_per_beat: round(r.ef, 3), easy: r.easy, hr_drift_percent: round(r.decoupling, 1), minutes: round(r.moving / 60) })));
      if (want.has('pace_at_hr')) {
        const lthrOn = (d: string) => lthrOf(at(`${d}T12:00:00`));
        const hr = a.heart_rate ?? Math.round(lthrOn(today) * 0.85);
        const points = hrSpeedSeries(rows, hr, lthrOn, today).filter((x) => x.day >= from);
        out.pace_at_hr = { heart_rate: hr, of_the_runs_of_days: HR_SPEED_DAYS, by_day: points.length ? csv(points.map((x) => ({ day: x.day, pace: paceOfSpeed(x.speed), runs: x.runs }))) : 'Too few runs, or their heart rates too alike.' };
      }
      if (want.has('vo2max')) {
        const max = now.maxHr ?? autoMaxHr(Object.values(summaries));
        const points = max ? hrVo2Runs(rows, summaries, now.restHr, max, (t) => { const v = at(t); return { restHr: v.restHr, maxHr: v.maxHr ?? max }; }) : [];
        out.vo2max = { the_value_now: `the median of the last ${HR_VO2_MEDIAN_DAYS} days`, by_run: csv(points.filter((x) => dayOfRun(x) >= from).map((x) => ({ day: dayOfRun(x), run: x.runId, vo2max: round(x.vo2max, 1) }))) };
      }
      return out;
    },
  }),
  tool({
    name: 'get_pace_curve', title: 'Pace and power curve', kind: 'read',
    description: 'The best stretch of every length from 30 s to 2 h within the runs asked for, and the run each comes from: the pace curve or the power curve of a block of training, of the races, of a pair of shoes. Give a second filter to set two beside each other.',
    input: { metric: z.enum(['speed', 'power']).optional().describe('speed by default: its values are paces'), filter: runFilter.optional(), against: runFilter.optional().describe('a second set of runs to compare with') },
    run: async (ws, a) => {
      const runs = await ws.runs();
      const metric = a.metric ?? 'speed';
      const source = (key: string, f: typeof a.filter) => ({ key, metric, ranges: Object.fromEntries(runsOf(runs, filterOf(f)).map((r) => [r.id, [[0, r.duration + 1]] as [number, number][]])) });
      const sources = [source('runs', a.filter), ...(a.against ? [source('against', a.against)] : [])];
      for (const s of sources) if (!Object.keys(s.ranges).length) throw new ToolError(`No run matches ${s.key === 'runs' ? 'the filter' : 'the second filter'}.`);
      const curves = (await cached(ws.folder, 'curves', JSON.stringify(sources), () => curvesOf(ws.folder, sources))).value;
      const show = (p: CurvePoint) => (metric === 'speed' ? paceOf(p.value) : `${round(p.value)} W`);
      const other = new Map((curves.against ?? []).map((p) => [p.duration, p]));
      const rows = curves.runs.map((p) => {
        const o = other.get(p.duration);
        return { length: clock(p.duration), [metric === 'speed' ? 'pace' : 'power']: show(p), day: localTime(p.date).slice(0, 10), run: p.runId, from_s: round(p.from), ...(a.against ? { against: o ? show(o) : '', against_day: o ? localTime(o.date).slice(0, 10) : '', against_run: o?.runId ?? '' } : {}) };
      });
      return { runs: sources.map((s) => Object.keys(s.ranges).length), curve: rows.length ? csv(rows) : 'No stretch with this metric.' };
    },
  }),
  tool({
    name: 'what_if', title: 'What if', kind: 'read',
    description: `Two questions to the models, changing nothing. "efforts": if I ran this (minutes or distance, with a pace), what would critical speed, the race predictions and VDOT be? "weeks": if the coming weeks held these percents of the load of a usual week (up to ${WHATIF_WEEKS}, 100 = as lately), how would fitness, fatigue and form go, and the fitted response?`,
    input: {
      efforts: z.array(effort).max(6).optional().describe('each two of: minutes, distance_m, pace_s_per_km'),
      weeks: z.array(z.number().min(0).max(WHATIF_MAX_PERCENT)).max(WHATIF_WEEKS).optional(),
    },
    run: async (ws, a) => {
      if (!a.efforts?.length && !a.weeks?.length) throw new ToolError('Give efforts, weeks or both.');
      const { today, rows, summaries, settings, report: { now }, at } = await performance(ws);
      const out: Record<string, unknown> = {};
      if (a.efforts?.length) {
        const efforts = a.efforts.map((e) => {
          const seconds = e.minutes !== undefined ? e.minutes * 60 : e.distance_m !== undefined && e.pace_s_per_km !== undefined ? (e.distance_m / 1000) * e.pace_s_per_km : null;
          const metres = e.distance_m ?? (e.minutes !== undefined && e.pace_s_per_km !== undefined ? (e.minutes * 60 * 1000) / e.pace_s_per_km : null);
          if (seconds === null || metres === null) throw new ToolError('An effort takes two of minutes, distance_m and pace_s_per_km.');
          return { seconds: Math.round(seconds), metres: Math.round(metres) };
        });
        for (const e of efforts) if (e.seconds < 30 || e.seconds > 4 * 3600 || e.metres / e.seconds < 1 || e.metres / e.seconds > 12) throw new ToolError('An effort out of range: 30 s to 4 h, at a speed someone runs.');
        const bests = now.curve.flatMap((e) => (e ? [{ duration: e.duration, speed: e.value }] : []));
        const ever = new Map<number, number>();
        for (const r of rows) for (const b of summaries[r.id]?.bests ?? []) if (b.speed !== null && b.speed > (ever.get(b.duration) ?? 0)) ever.set(b.duration, b.speed);
        const r = curveWhatIf(bests, efforts, ever, settings.performance.curve);
        const state = (s: CurveState) => kept({ critical_speed: paceOfSpeed(s.estimate?.critical?.rate), d_prime_m: round(s.estimate?.critical?.reserve), vdot: round(s.vdot, 1), predictions: Object.fromEntries(s.predictions.map((p) => [distanceName(p.distance), clock(p.seconds)])) });
        out.efforts = {
          now: state(r.now), then: state(r.then),
          each: r.efforts.map((e) => kept({ time: clock(e.effort.seconds), distance_m: e.effort.metres, pace: paceOfSpeed(e.speed), counts_as_best_of: clock(e.counts), changes_the_curve: e.raises, faster_than_anything_recorded: e.beyond || null, too_short_for_the_models: e.short || null })),
        };
      }
      if (a.weeks?.length) {
        const loaded = rows.flatMap((r) => (typeof r.load === 'number' ? [{ startTime: r.startTime, load: r.load }] : []));
        const r = loadWhatIf(loaded, settings.performance, today, a.weeks);
        const response = (criterion: 'hr' | 'vdot') => {
          const max = now.maxHr;
          const x = responseWhatIf(r, performancesFor(criterion, rows, summaries, now.restHr, max, today, (t) => { const v = at(t); return { restHr: v.restHr, maxHr: v.maxHr ?? max }; }));
          return x && { today: round(x.today, 1), at_the_end: round(x.end, 1), highest: { day: x.peak.date, value: round(x.peak.value, 1) }, after_rest: { day: x.rest.date, value: round(x.rest.value, 1) }, r2_on_days_left_out: round(x.r2cv, 2), performances: x.n };
        };
        out.weeks = kept({
          usual_week_load: round(r.recentWeek), heaviest_week_so_far: round(r.heaviest), today: formRow(r.today),
          weeks: r.weeks.map((w) => kept({ from: w.from, to: w.to, percent: w.percent, load: round(w.load), fitness: round(w.fitness, 1), fatigue: round(w.fatigue, 1), form_after: round(w.form, 1), change_of_fitness: round(w.ramp, 1), acute_chronic_ratio: round(w.acwr, 2), heavier_than_any_week_so_far: w.beyond || null })),
          by_day: csv(r.days.filter((d) => d.date > today).map((d) => formRow(d)!)),
          fitted_response_vo2max_from_hr: response('hr'), fitted_response_vdot: response('vdot'),
        });
      }
      return out;
    },
  }),
];
