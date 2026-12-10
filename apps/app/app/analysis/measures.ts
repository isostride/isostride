import type { Aggregate, Fact } from '@/lib/analysis';
import { distanceUnit, msg, number, paceUnit, signOf, toDistance, toPace } from '@/lib/i18n';
import { dayOfTime, minSec, type IndexedRun } from '@/lib/kernel';
import type { FormDay } from '@/lib/load';
import { MEASURED_KINDS, MEASURE_WORDS, measureUnit, type Measurement } from '@/lib/settings';

/** What the measures read their facts from: the runs, the Log's measurements, the load model's days. */
export interface Sources {
  runs: IndexedRun[];
  measurements: Measurement[];
  days: FormDay[];
  /** the unit of the load model chosen: TRIMP, rTSS */
  loadUnit: string;
}

export type MeasureGroup = 'runs' | 'log' | 'model';
export const GROUP_NAMES: Record<MeasureGroup, string> = { runs: msg('Runs'), log: msg('Log'), model: msg('Load model') };

/** A measure of the pivot: its facts, the aggregates that make sense of it, and its value in words. */
export interface Measure {
  key: string;
  /** a key of the texts */
  name: string;
  group: MeasureGroup;
  aggregates: Aggregate[];
  /** the aggregate it is added with */
  usual: Aggregate;
  facts: (s: Sources) => Fact<IndexedRun>[];
  /** a value with its unit */
  text: (v: number, s: Sources) => string;
  /** a value on the chart's axis, with the decimals its ticks need */
  tick: (v: number, decimals: number) => string;
  /** the lower, the higher (a pace) */
  invert?: boolean;
}

/** Each aggregate in words: keys of the texts. */
export const AGGREGATE_NAMES: Record<Aggregate, string> = {
  count: msg('count'), sum: msg('sum'), mean: msg('mean'), median: msg('median'), min: msg('min'), max: msg('max'), first: msg('first'), last: msg('last'), change: msg('change'),
};

const SPREAD: Aggregate[] = ['sum', 'mean', 'median', 'min', 'max'];
const LEVEL: Aggregate[] = ['mean', 'median', 'min', 'max'];
const STATE: Aggregate[] = ['last', 'first', 'mean', 'min', 'max', 'change'];
const LOGGED: Aggregate[] = ['mean', 'first', 'last', 'min', 'max', 'change', 'count'];

const runFacts = (value: (r: IndexedRun) => number | null | undefined, weight?: (r: IndexedRun) => number) => (s: Sources): Fact<IndexedRun>[] =>
  s.runs.flatMap((r) => {
    const v = value(r);
    return typeof v === 'number' && Number.isFinite(v) ? [{ day: dayOfTime(r.startTime), value: v, run: r, ...(weight ? { weight: weight(r) } : {}) }] : [];
  });

const hours = (sec: number) => {
  const m = Math.round(sec / 60);
  return `${number(Math.floor(m / 60))} h ${String(m % 60).padStart(2, '0')} min`;
};
const whole = (unit: string) => (v: number) => `${number(Math.round(v))} ${unit}`;
const plain = (v: number, d: number) => number(v, d);
const pace = (v: number) => `${minSec(toPace(v))} min${paceUnit()}`;

function logMeasure(kind: (typeof MEASURED_KINDS)[number]): Measure {
  const digits = kind === 'weight' || kind === 'vo2max' ? 1 : 0;
  const isPace = kind === 'thresholdPace';
  return {
    key: kind, name: MEASURE_WORDS[kind], group: 'log', aggregates: LOGGED, usual: 'mean', invert: isPace,
    facts: (s) => s.measurements.flatMap((m) => (m.kind === kind && typeof m.value === 'number' ? [{ day: m.day, value: m.value }] : [])),
    text: (v) => (isPace ? pace(v) : `${number(v, digits)} ${measureUnit(kind)}`),
    tick: (v, d) => (isPace ? minSec(toPace(v)) : number(v, d)),
  };
}

function modelMeasure(key: 'fitness' | 'fatigue' | 'form' | 'acwr', name: string): Measure {
  return {
    key, name, group: 'model', aggregates: STATE, usual: 'last',
    facts: (s) => s.days.flatMap((d) => (d[key] === null ? [] : [{ day: d.date, value: d[key] as number }])),
    text: (v) => (key === 'acwr' ? number(v, 2) : number(Math.round(v))),
    tick: plain,
  };
}

/** Every measure, in the order they are offered: the runs, the Log, the load model. */
export const MEASURES: Measure[] = [
  { key: 'runs', name: msg('Runs'), group: 'runs', aggregates: ['count'], usual: 'count', facts: runFacts(() => 1), text: (v) => number(v), tick: plain },
  { key: 'distance', name: msg('Distance'), group: 'runs', aggregates: SPREAD, usual: 'sum', facts: runFacts((r) => r.distance), text: (v) => `${number(toDistance(v), 1)} ${distanceUnit()}`, tick: (v, d) => number(toDistance(v), d) },
  { key: 'duration', name: msg('Time'), group: 'runs', aggregates: SPREAD, usual: 'sum', facts: runFacts((r) => r.duration), text: hours, tick: (v, d) => number(v / 3600, d) },
  { key: 'load', name: msg('Load'), group: 'runs', aggregates: SPREAD, usual: 'sum', facts: runFacts((r) => r.load), text: (v, s) => whole(s.loadUnit)(v), tick: plain },
  // The mean heart rate of the period's running: each run's weighed by its time.
  { key: 'hr', name: msg('Heart rate'), group: 'runs', aggregates: LEVEL, usual: 'mean', facts: runFacts((r) => (r.avgHeartRate && r.avgHeartRate > 0 ? r.avgHeartRate : null), (r) => r.duration), text: whole('bpm'), tick: plain },
  // The mean pace: each run's weighed by its distance, the period's time over its distance.
  { key: 'pace', name: msg('Pace'), group: 'runs', aggregates: LEVEL, usual: 'mean', invert: true, facts: runFacts((r) => (r.distance > 0 ? r.duration / (r.distance / 1000) : null), (r) => r.distance), text: pace, tick: (v) => minSec(toPace(v)) },
  { key: 'temperature', name: msg('Temperature'), group: 'runs', aggregates: LEVEL, usual: 'mean', facts: runFacts((r) => r.temperature), text: (v) => `${number(v, 1)} °C`, tick: plain },
  ...MEASURED_KINDS.map(logMeasure),
  modelMeasure('fitness', msg('Fitness')),
  modelMeasure('fatigue', msg('Fatigue')),
  modelMeasure('form', msg('Form')),
  modelMeasure('acwr', msg('ACWR')),
];

export const measureOf = (key: string): Measure | null => MEASURES.find((m) => m.key === key) ?? null;

/** A column of the pivot: a measure by an aggregate. */
export interface Value { measure: Measure; aggregate: Aggregate }

/** A column's id as the link keeps it: "load.sum". */
export const valueId = (v: Value) => `${v.measure.key}.${v.aggregate}`;

/** The columns a link holds (values=load.sum,hr.mean); those it does not know are left out, each once. */
export function parseValues(text: string | null): Value[] | null {
  if (text === null) return null;
  const out: Value[] = [];
  for (const id of text.split(',')) {
    const [key, agg] = id.split('.');
    const measure = measureOf(key);
    if (!measure || !measure.aggregates.includes(agg as Aggregate) || out.some((v) => valueId(v) === id)) continue;
    out.push({ measure, aggregate: agg as Aggregate });
  }
  return out;
}

/** The columns the screen opens with. */
export const DEFAULT_VALUES = parseValues('runs.count,distance.sum,duration.sum,load.sum,hr.mean,pace.mean')!;

/** A column's value in words: a change signed, a count as a number. */
export function valueText(v: Value, x: number, s: Sources): string {
  if (v.aggregate === 'count') return number(x);
  if (v.aggregate === 'change') return `${signOf(x, 1)}${v.measure.text(Math.abs(x), s)}`;
  return v.measure.text(x, s);
}
