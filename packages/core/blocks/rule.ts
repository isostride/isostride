import { isPace, metricInfo, minSec } from '@isostride/core/kernel';
import { msg } from '@isostride/core/i18n';
import { dimensionOf, isSet, predicates, withPredicate, type Dimension, type Predicate } from './dimensions';
import { SAVED_WORDS, SHOWN_WORDS, lengthName, routeName, type Words } from './words';
import { patternName, repsName } from './logical';
import { STAT_LABEL, TOTALS, type BlockParams, type Bounds, type Check, type Conditions, type MeasureCondition, type Rule, type RuleShape, type RunFilter, type Stat, type Tolerances } from './types';

/**
 * Rule blocks (the author's remodelling): the pure parts the Analysis screen and
 * the detection share: which runs a rule draws from, what a segment must meet on average, the
 * rule in words, the rule as the screen's link carries it, and a statistic over 10 s windows.
 */

export const EMPTY_FILTER: RunFilter = { dateFrom: null, dateTo: null, by: {} };

export const EMPTY_CONDITIONS: Conditions = { measures: [], start: 'any' };

/** A rule of a shape with nothing else set: every run, no condition; the fastest stretch one per run, the others every one. */
export function ruleOf(shape: RuleShape): Rule {
  return { runs: { ...EMPTY_FILTER, by: {} }, shape, conditions: { ...EMPTY_CONDITIONS, measures: [] }, pick: shape.type === 'fastest' ? 'best' : 'all', stat: 'avg' };
}

const NO_BOUNDS: Bounds = { min: null, max: null };
/** True when a range checks something. */
export const isBounded = (b: Bounds | null | undefined): b is Bounds => !!b && (b.min !== null || b.max !== null);
/** The range the conditions set on a measure by a check; open at both ends when they set none. */
export const boundsOn = (c: Conditions, metric: string, on: Check): Bounds => { const m = c.measures.find((x) => x.metric === metric && x.on === on); return m ? { min: m.min, max: m.max } : NO_BOUNDS; };
/** The conditions with a measure's range by a check set (in its place, or last), or taken away with an open one. */
export function withMeasure(c: Conditions, metric: string, on: Check, b: Bounds): Conditions {
  const k = c.measures.findIndex((x) => x.metric === metric && x.on === on);
  const entry: MeasureCondition = { metric, on, min: b.min, max: b.max };
  const measures = !isBounded(b) ? c.measures.filter((_, i) => i !== k) : k >= 0 ? c.measures.map((x, i) => (i === k ? entry : x)) : [...c.measures, entry];
  return { ...c, measures };
}

/**
 * A rule as a file or a link kept it before the registry of dimensions and the one list of conditions: a field of the run
 * filter for each dimension it had (the title, the tags, the gear, the laps; the Log's values as a list), and a pair of
 * fields for each condition (pace, heart rate, distance, duration, on average and always; one other metric; a list with
 * `every` and `stat`).
 */
interface StoredFilter extends Partial<RunFilter> {
  title?: string; workoutTypes?: string[]; techniqueCues?: string[]; shoes?: string[]; heartRateSources?: string[]; devices?: string[];
  tags?: Record<string, string[]>; lapsMin?: number | null; lapsMax?: number | null; measured?: { kind: string; min: number | null; max: number | null }[];
}
interface StoredConditions {
  paceMin?: number | null; paceMax?: number | null; hrMin?: number | null; hrMax?: number | null; distanceMin?: number | null; distanceMax?: number | null;
  durationMin?: number | null; durationMax?: number | null; alwaysHrMin?: number | null; alwaysHrMax?: number | null; alwaysPaceMin?: number | null; alwaysPaceMax?: number | null;
  metric?: string | null; metricMin?: number | null; metricMax?: number | null;
  measures?: { metric: string; min: number | null; max: number | null; on?: Check; every?: boolean; stat?: Stat }[];
  inRunTime?: Bounds; inRunDistance?: Bounds; start?: Conditions['start'];
}
// i18n-ignore: the keys of the dimensions, not texts
const LISTS = [['workoutTypes', 'workoutType'], ['techniqueCues', 'techniqueCue'], ['shoes', 'shoes'], ['heartRateSources', 'heartRateSource'], ['devices', 'device']] as const;

/** The run filter of a stored rule as the registry keeps it: every dimension's predicate in `by`, by its key. */
export function filterFromStored(f: StoredFilter = {}): RunFilter {
  const by: RunFilter['by'] = {};
  if (f.title?.trim()) by.title = { contains: f.title };
  for (const [list, key] of LISTS) if (f[list]?.length) by[key] = { in: f[list]! };
  // i18n-ignore: the keys of the dimensions, not texts
  for (const [kind, values] of Object.entries(f.tags ?? {})) if (values?.length) by[`tag:${kind}`] = { in: values };
  if ((f.lapsMin ?? null) !== null || (f.lapsMax ?? null) !== null) by.laps = { min: f.lapsMin ?? null, max: f.lapsMax ?? null };
  // i18n-ignore: the keys of the dimensions, not texts
  for (const m of f.measured ?? []) by[`measured:${m.kind}`] = { min: m.min, max: m.max };
  return { dateFrom: f.dateFrom ?? null, dateTo: f.dateTo ?? null, ...(f.layout ? { layout: f.layout } : {}), by: { ...by, ...f.by } };
}

/** The conditions of a stored rule as one list: a range a measure and a check, in the order a rule names them. */
export function conditionsFromStored(c: StoredConditions = {}): Conditions {
  const measures: MeasureCondition[] = [];
  const add = (metric: string, on: Check, min?: number | null, max?: number | null) => {
    if ((min ?? null) === null && (max ?? null) === null) return;
    if (!measures.some((m) => m.metric === metric && m.on === on)) measures.push({ metric, on, min: min ?? null, max: max ?? null });
  };
  // i18n-ignore: the keys of the measures, not texts
  add('distance', 'total', c.distanceMin, c.distanceMax);
  // i18n-ignore
  add('duration', 'total', c.durationMin, c.durationMax);
  // i18n-ignore
  add('speed', 'avg', c.paceMin, c.paceMax);
  // i18n-ignore
  add('heartRate', 'avg', c.hrMin, c.hrMax);
  if (c.metric) add(c.metric, 'avg', c.metricMin, c.metricMax);
  // i18n-ignore
  add('heartRate', 'every', c.alwaysHrMin, c.alwaysHrMax);
  // i18n-ignore
  add('speed', 'every', c.alwaysPaceMin, c.alwaysPaceMax);
  for (const m of c.measures ?? []) add(m.metric, m.on ?? (m.every ? 'every' : m.stat ?? 'avg'), m.min, m.max);
  return { measures, ...(isBounded(c.inRunTime) ? { inRunTime: c.inRunTime } : {}), ...(isBounded(c.inRunDistance) ? { inRunDistance: c.inRunDistance } : {}), start: c.start ?? 'any' };
}

/** A rule read from a file or a link, of any version, as the one model has it. */
export function ruleFromStored(r: { runs?: StoredFilter; shape: RuleShape; conditions?: StoredConditions; pick: Rule['pick']; stat: Stat; stats?: Record<string, Stat> }): Rule {
  return { runs: filterFromStored(r.runs), shape: r.shape, conditions: conditionsFromStored(r.conditions), pick: r.pick, stat: r.stat, ...(r.stats && Object.keys(r.stats).length ? { stats: r.stats } : {}) };
}

const mmss = minSec;
/** A position in the run in words: "10–30 min", "from 5 km" (s or m kept). */
// A time into the run in whole minutes, or as m:ss when either end has seconds ("14:00–18:19 min").
const inRunRange = (w: Words, kind: 'time' | 'distance', min: number | null, max: number | null) =>
  kind === 'time' ? range(w, min, max, [min, max].some((v) => v !== null && Math.round(v) % 60 !== 0) ? minSec : (v) => w.num(Math.round(v / 60)), ' min') : range(w, min, max, (v) => w.num(+w.dist(v).toFixed(2)), ` ${w.distUnit()}`);
const range = (w: Words, min: number | null, max: number | null, f: (v: number) => string, unit: string) =>
  min !== null && max !== null ? `${f(min)}–${f(max)}${unit}` : min !== null ? w.t('from {value}', { value: `${f(min)}${unit}` }) : max !== null ? w.t('to {value}', { value: `${f(max)}${unit}` }) : null;

/** The stretch of a rule in words: "Fastest 5 min", "Laps", "Same route: 5.2 km north-bound"; in the language in use unless given the saved words. */
export function shapeName(shape: RuleShape, w: Words = SHOWN_WORDS): string {
  if (shape.type === 'run') return w.t('Runs');
  if (shape.type === 'lap') return shape.planned ? w.t('Laps set up as {length}', { length: lengthName(shape.planned.kind, shape.planned.target, w) }) : w.t('Laps');
  if (shape.type === 'steady') return w.t('Steady {min} min or more', { min: w.num(+(shape.minDuration / 60).toFixed(1)) });
  if (shape.type === 'main') return w.t('Main effort of the run');
  if (shape.type === 'span') return w.t('{range} into the run', { range: inRunRange(w, shape.kind, shape.from, shape.to) ?? '' });
  if (shape.type === 'pattern' && shape.workout) return w.t('Reps of the workout {name}', { name: shape.workout });
  if (shape.type === 'pattern') return shape.match === 'similar' ? w.t('Reps of {reps}, any layout', { reps: repsName(shape.laps, w) }) : w.t('Reps of {layout}', { layout: patternName(shape.laps, w) });
  if (shape.type === 'route') return w.t('Same route: {route}', { route: routeName(shape.length, shape.heading, w) });
  if (shape.type === 'profile') {
    const k = shape.key;
    const climb = k.altitude ? Math.round(k.altitude.reduce((s, a, i, xs) => s + (i && a > xs[i - 1] ? a - xs[i - 1] : 0), 0)) : null;
    const vars = { km: w.num(w.dist(k.distance), 1), unit: w.distUnit(), climb: w.num(Math.round(w.elev(climb ?? 0))), climbUnit: w.elevUnit(), pace: mmss(Math.round(w.pace(k.pace))) };
    return climb === null ? w.t('Same profile: {km} {unit}, pace shape of {pace}', vars) : w.t('Same profile: {km} {unit}, {climb} {climbUnit} up, pace shape of {pace}', vars);
  }
  const length = lengthName(shape.kind, shape.target, w);
  return shape.effort ? w.t('Fastest {length}, run as an effort', { length }) : w.t('Fastest {length}', { length });
}

/**
 * A block of an older kind, or a suggestion, as the one model has it: a rule. A route segment
 * keeps its track, a workout lap is a lap set up as its length, a steady fragment a stretch whose
 * pace stays in its band, an effort the fastest stretch run as an effort, a workout type the main
 * effort of its runs, a lap pattern its effort laps, a profile its stretch most alike.
 */
export function asRule(p: BlockParams, tol: Tolerances): Rule {
  // A rule kept by a file of any version (a suggestion, an effort's definition): read as the one model has it.
  if (p.type === 'rule') { const { type: _type, ...r } = p; return ruleFromStored(r); }
  if (p.type === 'route') return ruleOf({ type: 'route', track: p.track, length: p.length, heading: p.heading });
  if (p.type === 'structure') return ruleOf({ type: 'lap', planned: { kind: p.kind, target: p.target, tolerance: p.tolerance } });
  if (p.type === 'steady') return { ...ruleOf({ type: 'steady', minDuration: p.minDuration }), conditions: withMeasure(EMPTY_CONDITIONS, 'speed', 'every', { min: tol.paceMin, max: tol.paceMax }) };
  if (p.type === 'effort') return { ...ruleOf({ type: 'fastest', kind: p.kind, target: p.target, effort: true }), conditions: { ...EMPTY_CONDITIONS, start: tol.start } };
  if (p.type === 'tag') return { ...ruleOf({ type: 'main' }), runs: withPredicate(EMPTY_FILTER, dimensionOf('workoutType')!, { in: [p.workoutType] }) };
  if (p.type === 'pattern') return ruleOf({ type: 'pattern', laps: p.laps, tolerance: p.tolerance });
  return ruleOf({ type: 'profile', key: p.key, minScore: p.minScore });
}

/** A definition in the one model: its params a rule (an older kind read as one), its tolerances kept. */
export function asRuleDefinition<T extends { params: BlockParams; tolerances: Tolerances }>(d: T): T {
  return d.params.type === 'rule' && d.params.runs?.by && Array.isArray(d.params.conditions?.measures) ? d : { ...d, params: { type: 'rule', ...asRule(d.params, d.tolerances) } };
}

/**
 * "Fastest 5 min · HR never below 160 · since 2026-03-01": the rule in words, in a fixed order, as its
 * name. In English as the data folder keeps it, unless given the words of the language in use.
 */
export function ruleName(r: Rule, w: Words = SAVED_WORDS): string {
  const c = r.conditions;
  const f = r.runs;
  const dims = predicates(f);
  const n2 = (v: number) => w.num(+v.toFixed(2));
  const total = (metric: string) => boundsOn(c, metric, 'total');
  const [pace, hr, paceAlways, hrAlways] = [boundsOn(c, 'speed', 'avg'), boundsOn(c, 'heartRate', 'avg'), boundsOn(c, 'speed', 'every'), boundsOn(c, 'heartRate', 'every')];
  const parts = [
    shapeName(r.shape, w),
    // The measures in a fixed order, whatever the order they were added in: the length, the pace and the heart rate
    // on average, the others by a statistic, then what holds in every 10 s window.
    range(w, total('distance').min, total('distance').max, (v) => n2(w.dist(v)), ` ${w.distUnit()}`),
    range(w, total('duration').min, total('duration').max, (v) => w.num(Math.round(v / 60)), ' min'),
    range(w, pace.min, pace.max, (v) => mmss(w.pace(v)), ` ${w.paceUnit()}`),
    range(w, hr.min, hr.max, (v) => w.num(v), ' bpm'),
    ...c.measures.filter((m) => m.on !== 'every' && m.on !== 'total' && !(m.on === 'avg' && (m.metric === 'speed' || m.metric === 'heartRate'))).map((m) => measureWords(m, w)),
    hrAlways.min !== null ? w.t('HR never below {hr}', { hr: w.num(hrAlways.min) }) : null,
    hrAlways.max !== null ? w.t('HR never above {hr}', { hr: w.num(hrAlways.max) }) : null,
    isBounded(paceAlways) ? w.t('pace always {range}', { range: range(w, paceAlways.min, paceAlways.max, (v) => mmss(w.pace(v)), ` ${w.paceUnit()}`) ?? '' }) : null,
    ...c.measures.filter((m) => m.on === 'every' && m.metric !== 'speed' && m.metric !== 'heartRate').map((m) => measureWords(m, w)),
    ...([['time', c.inRunTime], ['distance', c.inRunDistance]] as const).map(([k, b]) => { const r = b ? inRunRange(w, k, b.min, b.max) : null; return r ? w.t('{range} into the run', { range: r }) : null; }),
    c.start === 'standing' ? w.t('standing start') : c.start === 'flying' ? w.t('flying start') : null,
    // The dimensions the runs are chosen by: the title and the members first (the runner's tags, gear and devices
    // as they are), then the period, then the ranges ("Body weight that day 70–72 kg").
    ...dims.filter(([d]) => d.kind !== 'range').flatMap(([d, p]) => dimensionWords(d, p, w)),
    f.dateFrom && f.dateTo ? `${w.day(f.dateFrom)} – ${w.day(f.dateTo)}` : f.dateFrom ? w.t('since {date}', { date: w.day(f.dateFrom) }) : f.dateTo ? w.t('to {value}', { value: w.day(f.dateTo) }) : null,
    ...dims.filter(([d]) => d.kind === 'range').flatMap(([d, p]) => dimensionWords(d, p, w)),
    f.layout ? (f.layout.match === 'similar' ? w.t('runs with {reps}', { reps: repsName(f.layout.laps, w) }) : w.t('runs of {layout}', { layout: patternName(f.layout.laps, w) })) : null,
    r.shape.type !== 'run' && r.shape.type !== 'fastest' && r.pick === 'best' ? w.t('best of each run') : null,
    r.shape.type === 'fastest' && r.pick === 'all' ? w.t('every one') : null,
    r.stat !== 'avg' ? w.t(STAT_LABEL[r.stat]) : null,
    // A measure aggregated otherwise than the rest: "Heart rate: maximum"; not said again when its condition, above, names the statistic.
    ...Object.entries(r.stats ?? {}).filter(([k, st]) => st !== r.stat && !isBounded(boundsOn(c, k, st))).map(([k, st]) => w.t('{metric}: {stat}', { metric: w.t(metricInfo(k).name), stat: w.t(STAT_LABEL[st]) })),
  ].filter((p): p is string => p !== null);
  // Whole runs with nothing else set: every run.
  if (parts.length === 1 && r.shape.type === 'run') return w.t('All runs');
  return parts.join(' · ');
}

/** A condition on a metric in a rule's name: "Power 300–350 W", "Cadence always from 170 spm"; null with no bound. */
function measureWords(m: MeasureCondition, w: Words): string | null {
  if (TOTALS.includes(m.metric)) return null;
  const info = metricInfo(m.metric);
  const text = range(w, m.min, m.max, isPace(m.metric) ? (v) => mmss(w.pace(v)) : (v) => w.num(+v.toFixed(2)), isPace(m.metric) ? ` ${w.paceUnit()}` : info.unit ? ` ${info.unit}` : '');
  if (!text) return null;
  if (m.on === 'every') return w.t('{metric} always {range}', { metric: w.t(info.name), range: text });
  // Checked on another aggregation: "Heart rate maximum 150–170 bpm".
  return m.on !== 'avg' && m.on !== 'total' ? `${w.t(info.name)} ${w.t(STAT_LABEL[m.on])} ${text}` : `${w.t(info.name)} ${text}`;
}

/** A dimension's predicate in a rule's name: a title in quotes, members as they are (a weekday by its name), a range by its phrase. */
function dimensionWords(d: Dimension, p: Predicate, w: Words): string[] {
  if (!isSet(p)) return [];
  if ('contains' in p) return [w.t('“{title}”', { title: p.contains.trim() })];
  if ('in' in p) return p.in.map((v) => (d.member ? w.t(d.member(v)) : v));
  const unit = d.pace ? ` min${w.paceUnit()}` : d.unit?.() ? ` ${d.unit()}` : '';
  const text = range(w, p.min, p.max, d.pace ? (v) => mmss(w.pace(v)) : (v) => w.num(+v.toFixed(1)), unit);
  return text ? [w.t(d.phrase ?? DEFAULT_PHRASE, { name: w.t(d.name), range: text })] : [];
}
const DEFAULT_PHRASE = msg('{name} {range}');

/** Only what differs from the empty rule, so the link stays short. */
function compact(r: Rule): unknown {
  const drop = <T extends object>(o: T, empty: T) => Object.fromEntries(Object.entries(o).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((empty as Record<string, unknown>)[k])));
  const base = ruleOf(r.shape);
  return { s: r.shape, f: drop(r.runs, EMPTY_FILTER), c: drop(r.conditions, EMPTY_CONDITIONS), ...(r.pick !== base.pick ? { p: r.pick } : {}), ...(r.stat !== 'avg' ? { t: r.stat } : {}), ...(r.stats && Object.keys(r.stats).length ? { st: r.stats } : {}) };
}

const toBase64Url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (code: string) => new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)));

/** A rule as the Analysis link carries it: letters, digits, "-" and "_" only. */
export function encodeRule(r: Rule): string {
  return toBase64Url(JSON.stringify(compact(r)));
}

/** A rule read back from the link; null when it is not one. */
export function decodeRule(code: string): Rule | null {
  try {
    const o = JSON.parse(fromBase64Url(code)) as { s?: RuleShape; f?: StoredFilter; c?: StoredConditions; p?: Rule['pick']; t?: Stat; st?: Record<string, Stat> };
    const shape = o.s;
    if (!shape || !['run', 'lap', 'fastest', 'steady', 'pattern', 'span'].includes(shape.type)) return null;
    if (shape.type === 'span' && !(shape.from >= 0 && (shape.kind === 'time' || shape.kind === 'distance') && (shape.to === null || shape.to > shape.from))) return null;
    if (shape.type === 'pattern' && !(Array.isArray(shape.laps) && shape.laps.some((l) => l.effort) && shape.tolerance >= 0)) return null;
    if (shape.type === 'pattern' && shape.workout !== undefined && typeof shape.workout !== 'string') return null;
    if (shape.type === 'fastest' && !(shape.target > 0 && (shape.kind === 'time' || shape.kind === 'distance'))) return null;
    if (shape.type === 'steady' && !(shape.minDuration > 0)) return null;
    const base = ruleOf(shape);
    return { runs: filterFromStored(o.f), shape, conditions: conditionsFromStored(o.c), pick: o.p === 'best' || o.p === 'all' ? o.p : base.pick, stat: o.t && o.t in STAT_LABEL ? o.t : 'avg', ...(o.st ? { stats: Object.fromEntries(Object.entries(o.st).filter(([, v]) => v in STAT_LABEL)) } : {}) };
  } catch {
    return null;
  }
}

/** Lengths of a fastest stretch the builder offers. */
export const STRETCH_PRESETS: { kind: 'time' | 'distance'; target: number }[] = [
  { kind: 'time', target: 300 }, { kind: 'time', target: 600 }, { kind: 'time', target: 1200 }, { kind: 'time', target: 1800 }, { kind: 'time', target: 3600 },
  { kind: 'distance', target: 1000 }, { kind: 'distance', target: 3000 }, { kind: 'distance', target: 5000 }, { kind: 'distance', target: 10000 },
];
