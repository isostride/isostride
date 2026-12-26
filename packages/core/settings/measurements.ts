import { msg, paceUnit } from '@isostride/core/i18n';
import { dayOfTime } from '@isostride/core/kernel';
import { DEFAULT_PERFORMANCE, PERFORMANCE_RANGES, type PerformanceSettings } from './performance';

/**
 * The runner's values over time as a log of measurements and changes (a value changed today must not
 * rewrite history; a calendar marks the measurements and changes, each of which can be added or
 * deleted): each entry sets one value on one day, the resting heart rate measured, the
 * maximum from a test, the threshold pace, the critical power, or the zones of one metric. A value holds
 * from its entry's day until the next entry of the same value; before the first, the first holds (nothing
 * earlier is known). A value with no entry is the settings' own on every day. The settings' current values
 * are those of the latest entries (readSettings keeps them so), so the rest of the app reads them as ever.
 * The load model, the sex, the time constants and the thresholds of the checks are the runner's choices,
 * not measurements: they apply throughout.
 */

/**
 * What an entry sets: the values of the models (the heart rates, the thresholds), what else the runner
 * measures of themself (VO2max, the lactate threshold and the like: the VO2max of a lab or a test,
 * the heart rates of the lactate threshold, LT2, and of the aerobic threshold, LT1, the body weight), or
 * the zones of a metric.
 */
export type MeasureKind = 'restHr' | 'maxHr' | 'lthr' | 'aerobicHr' | 'thresholdPace' | 'thresholdPower' | 'vo2max' | 'weight' | 'zones';
/** The values the models rest on, kept in the performance settings too (their latest, by readSettings). */
export const MODEL_KINDS = ['restHr', 'maxHr', 'thresholdPace', 'thresholdPower'] as const;
/** A value an entry may leave to the runs (null): the maximum heart rate, the thresholds. */
export const FROM_RUNS: readonly MeasureKind[] = ['maxHr', 'thresholdPace', 'thresholdPower'];
/** A measured value's kind in words: keys of the texts, shown with t(). */
export const MEASURE_WORDS: Record<Exclude<MeasureKind, 'zones'>, string> = {
  restHr: msg('Resting heart rate'), maxHr: msg('Maximum heart rate'), lthr: msg('Lactate threshold heart rate'), aerobicHr: msg('Aerobic threshold heart rate'),
  thresholdPace: msg('Threshold pace'), thresholdPower: msg('Critical power'), vo2max: msg('VO2max'), weight: msg('Body weight'),
};
/** The kinds of measured value, in the order they are offered. */
export const MEASURED_KINDS = Object.keys(MEASURE_WORDS) as Exclude<MeasureKind, 'zones'>[];
/** The unit a kind is written in (a pace in the unit chosen, requirement "Units chosen"). */
const UNIT: Partial<Record<MeasureKind, string>> = { thresholdPower: 'W', vo2max: 'ml/kg/min', weight: 'kg', zones: '' };
export const measureUnit = (kind: MeasureKind): string => (kind === 'thresholdPace' ? `min${paceUnit()}` : UNIT[kind] ?? 'bpm');
/** The range a measured value may lie in: bpm, s/km, W, ml/kg/min, kg. */
export const MEASURE_RANGES: Record<Exclude<MeasureKind, 'zones'>, readonly [number, number]> = {
  restHr: PERFORMANCE_RANGES.restHr, maxHr: PERFORMANCE_RANGES.maxHr, thresholdPace: PERFORMANCE_RANGES.thresholdPace, thresholdPower: PERFORMANCE_RANGES.thresholdPower,
  lthr: [80, 230], aerobicHr: [70, 220], vo2max: [15, 95], weight: [25, 250],
};

/** What a metric's zones may be shares of (the metrics' zones tied to the measurements): a measurement of the calendar. */
export type ZoneAnchor = 'maxHr' | 'hrReserve' | 'lthr' | 'thresholdPace' | 'thresholdPower';
/** Zones as shares of a measurement, in %, Z1 up: their boundaries follow it, day by day. */
export interface ZoneRule { of: ZoneAnchor; shares: number[] }
/** A metric's zones: their boundaries, or shares of a measurement. */
export type ZoneDef = number[] | ZoneRule;
export const isRule = (v: unknown): v is ZoneRule => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The metrics whose zones change with the runner's fitness, kept in the Log as measurements, each holding
 * from its day (zones set in the Log leave the metrics of Settings, which keep only the standard ones,
 * such as ground contact time, that do not depend on fitness):
 * heart rate, pace, power, effort pace and efficiency. The zones of the others (cadence, the running form)
 * are the same at any fitness: set once in Settings, they apply to every run.
 */
export const LOG_ZONE_METRICS: readonly string[] = ['heartRate', 'speed', 'power', 'effortPace', 'efficiency'];
/** Whether a metric's zones are kept in the Log (LOG_ZONE_METRICS). */
export const isLogZone = (metric: string): boolean => LOG_ZONE_METRICS.includes(metric);

/**
 * The measurements a metric's zones may be shares of, with the shares offered at first: heart rate of the
 * maximum (60/70/80/90 %, Edwards' bands), of the reserve (Karvonen) or of the lactate threshold heart rate
 * (Friel's: 85/90/95/100 %), pace of the threshold pace
 * (Friel's run zones, as zonesFromPace), power of the critical power (Stryd's, as zonesFromPower).
 */
export const ZONE_ANCHORS: Record<string, { of: ZoneAnchor; shares: number[] }[]> = {
  heartRate: [{ of: 'maxHr', shares: [60, 70, 80, 90] }, { of: 'hrReserve', shares: [60, 70, 80, 90] }, { of: 'lthr', shares: [85, 90, 95, 100] }],
  speed: [{ of: 'thresholdPace', shares: [129, 114, 106, 99] }],
  power: [{ of: 'thresholdPower', shares: [80, 90, 100, 115] }],
};

/** The boundaries of zones as shares of a measurement, by the values of a day; null without the measurement. */
export function resolveRule(rule: ZoneRule, v: Pick<RunnerValues, 'restHr' | 'maxHr' | 'thresholdPace' | 'thresholdPower'> & Partial<Pick<RunnerValues, 'lthr'>>): number[] | null {
  const base = rule.of === 'hrReserve' || rule.of === 'maxHr' ? v.maxHr : v[rule.of] ?? null;
  if (base === null) return null;
  const at = (p: number) => Math.round(rule.of === 'hrReserve' ? v.restHr + ((base - v.restHr) * p) / 100 : (base * p) / 100);
  const b = [...new Set(rule.shares.map(at))];
  // A pace: the slowest boundary first, as the zones of a pace run (Z1 the slowest).
  return rule.of === 'thresholdPace' ? b.sort((x, y) => y - x) : b.sort((x, y) => x - y);
}

/** A measurement or a change, kept in settings.json under `measurements`. */
export interface Measurement {
  /** the day it holds from, YYYY-MM-DD */
  day: string;
  kind: MeasureKind;
  /** for zones: the metric whose zones they are */
  metric?: string;
  /** bpm, s/km, W, ml/kg/min or kg; null: from the runs (the maximum heart rate, the thresholds); for zones the boundaries, Z1 up, or shares of a measurement */
  value: number | null | ZoneDef;
  /** what the runner noted: how it was measured */
  note?: string;
}

/** What settings.json holds of the log. */
export interface MeasurementsPart {
  /** in the order of their days */
  measurements?: Measurement[];
  /**
   * The settings' own values from before the first entry of each, by seriesKey (its zones empty for none): what holds again
   * once the last entry of it is removed, which left the removed value in the settings before.
   */
  own?: Record<string, number | null | number[]>;
}

/** The values a run is computed by. */
export interface RunnerValues {
  /** bpm */
  restHr: number;
  /** bpm; null: the highest held in the runs */
  maxHr: number | null;
  /** s/km; null: the critical speed of the 90 days up to each run */
  thresholdPace: number | null;
  /** W; null: the critical power of the 90 days up to each run */
  thresholdPower: number | null;
  /** bpm, the lactate threshold (LT2); null: none measured */
  lthr: number | null;
  /** bpm, the aerobic threshold (LT1); null: none measured */
  aerobicHr: number | null;
  /** ml/kg/min, of a lab or a test; null: none measured */
  vo2max: number | null;
  /** kg; null: none measured */
  weight: number | null;
  /** by metric key: the boundaries between its zones, Z1 up */
  zones: Record<string, number[]>;
}

/** The values a run is computed by: those that held on its day. */
export type ValuesAt = (startTime: string) => RunnerValues;

/** Raised when the runner's values or their log change: what shows them reads them again. */
// i18n-ignore
export const VALUES_CHANGED = 'isostride:values';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export { dayOfTime };
/** Today, in the local time of the device. */
export const today = (): string => dayOfTime(new Date().toISOString());
/** The day `n` days after `day` (before it when negative). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayOfTime(d.toISOString());
}

/** The value an entry belongs to: its kind, and for zones its metric. */
// i18n-ignore
export const seriesKey = (m: Pick<Measurement, 'kind' | 'metric'>): string => (m.kind === 'zones' ? `zones:${m.metric}` : m.kind);
/** Two entries of one value on one day: one replaces the other. */
export const sameEntry = (a: Measurement, b: Measurement): boolean => a.day === b.day && seriesKey(a) === seriesKey(b);

/** The settings' values that are current. */
export const currentValues = (s: { zones: Record<string, number[]>; performance: PerformanceSettings }): RunnerValues => ({
  restHr: s.performance.restHr, maxHr: s.performance.maxHr, thresholdPace: s.performance.thresholdPace, thresholdPower: s.performance.thresholdPower,
  lthr: null, aerobicHr: null, vo2max: null, weight: null, zones: s.zones,
});

const inRange = (kind: Exclude<MeasureKind, 'zones'>, v: unknown): v is number => {
  const [lo, hi] = MEASURE_RANGES[kind];
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
};

/** The entries in the order of their days, then of their values. */
export const byDay = (ms: Measurement[]): Measurement[] => [...ms].sort((a, b) => a.day.localeCompare(b.day) || seriesKey(a).localeCompare(seriesKey(b)));

/** The entries of a file that read; of two of one value on one day, the later in the file. */
export function parseMeasurements(v: unknown, sortZones: (metric: string, values: number[]) => number[]): Measurement[] {
  if (!Array.isArray(v)) return [];
  const out: Measurement[] = [];
  for (const raw of v as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    if (typeof o.day !== 'string' || !DAY_RE.test(o.day) || typeof o.kind !== 'string' || (o.kind !== 'zones' && !(o.kind in MEASURE_RANGES))) continue;
    const kind = o.kind as MeasureKind;
    let value: Measurement['value'];
    let metric: string | undefined;
    if (kind === 'zones') {
      // Only the zones that change with fitness are measurements; the others are set once in Settings.
      if (typeof o.metric !== 'string' || !isLogZone(o.metric)) continue;
      metric = o.metric;
      if (Array.isArray(o.value)) value = sortZones(metric, (o.value as unknown[]).map(Number));
      else if (isRule(o.value) && ZONE_ANCHORS[metric]?.some((a) => a.of === (o.value as ZoneRule).of) && Array.isArray((o.value as ZoneRule).shares)) {
        const shares = [...new Set((o.value as ZoneRule).shares.map(Number).filter((x) => Number.isFinite(x) && x > 0 && x <= 300))].sort((a, b) => a - b);
        if (!shares.length) continue;
        value = { of: (o.value as ZoneRule).of, shares };
      } else continue;
    } else if (o.value === null && FROM_RUNS.includes(kind)) value = null;
    else if (inRange(kind, o.value)) value = o.value;
    else continue;
    const note = typeof o.note === 'string' && o.note.trim() ? o.note.trim().slice(0, 200) : undefined;
    const m: Measurement = { day: o.day, kind, ...(metric ? { metric } : {}), value, ...(note ? { note } : {}) };
    const at = out.findIndex((x) => sameEntry(x, m));
    if (at >= 0) out.splice(at, 1);
    out.push(m);
  }
  return byDay(out);
}

/** The values of before the first entries a file holds, as `own` keeps them: those that read. */
export function parseOwn(v: unknown, sortZones: (metric: string, values: number[]) => number[]): Record<string, number | null | number[]> {
  if (!v || typeof v !== 'object') return {};
  const out: Record<string, number | null | number[]> = {};
  for (const [key, x] of Object.entries(v)) {
    const metric = key.startsWith('zones:') ? key.slice('zones:'.length) : null;
    if (metric !== null) { if (isLogZone(metric) && Array.isArray(x)) out[key] = sortZones(metric, x.map(Number)); }
    else if ((MODEL_KINDS as readonly string[]).includes(key) && (x === null ? FROM_RUNS.includes(key as MeasureKind) : inRange(key as Exclude<MeasureKind, 'zones'>, x))) out[key] = x as number | null;
  }
  return out;
}

/** The entries of one value, in the order of their days. */
const seriesOf = (ms: Measurement[], key: string) => ms.filter((m) => seriesKey(m) === key);
/** The entry of a value that holds on a day: the last begun, or before every one the first. */
function holding(ms: Measurement[], key: string, day: string): Measurement | undefined {
  const series = seriesOf(ms, key);
  let pick: Measurement | undefined;
  for (const m of series) if (m.day <= day) pick = m;
  return pick ?? series[0];
}

type Settings = MeasurementsPart & { zones: Record<string, number[]>; performance: PerformanceSettings; defaults?: boolean };

/** The values that held on a day. */
export function valuesOn(s: Settings, day: string): RunnerValues {
  const current = currentValues(s);
  const ms = s.measurements ?? [];
  if (!ms.length) return current;
  const held = Object.fromEntries(MEASURED_KINDS.map((k) => [k, holding(ms, k, day)?.value ?? current[k]])) as Omit<RunnerValues, 'zones'>;
  const zones = { ...current.zones };
  for (const metric of new Set(ms.filter((m) => m.kind === 'zones').map((m) => m.metric!))) {
    const v = holding(ms, `zones:${metric}`, day)!.value as ZoneDef;
    // Shares of a measurement: by the measurement of that day; without it, the zones as they are now.
    zones[metric] = isRule(v) ? resolveRule(v, held) ?? current.zones[metric] ?? [] : v;
  }
  return { ...held, zones };
}

/** The values a run is computed by, for core/load: by the day of its start. */
export const valuesAtOf = (s: Settings): ValuesAt => (startTime) => valuesOn(s, dayOfTime(startTime));

/** The settings' current values made those of the latest entries (a value without entries stays as it is). */
export function withLatest<T extends Settings>(s: T): T {
  const ms = s.measurements ?? [];
  if (!ms.length) return s;
  const last = (key: string) => seriesOf(ms, key).at(-1);
  const performance = { ...s.performance };
  for (const k of MODEL_KINDS) {
    const m = last(k);
    if (m) (performance as Record<string, unknown>)[k] = m.value;
  }
  // The maximum not above the resting heart rate is left to the runs, as a file read holds it.
  if (performance.maxHr !== null && performance.maxHr <= performance.restHr) performance.maxHr = null;
  const zones = { ...s.zones };
  for (const metric of new Set(ms.filter((m) => m.kind === 'zones').map((m) => m.metric!))) {
    const def = last(`zones:${metric}`)!.value as ZoneDef;
    const v = isRule(def) ? resolveRule(def, { ...performance, lthr: (last('lthr')?.value as number | undefined) ?? null }) ?? s.zones[metric] ?? [] : def;
    if (v.length) zones[metric] = v; else delete zones[metric];
  }
  return { ...s, performance, zones };
}

/**
 * The settings with other entries, their current values those of the latest. A value whose first entry comes is kept as it
 * was; one whose last entry goes is that again, or the default where nothing of it is known (a file of before).
 */
export function withEntries<T extends Settings>(s: T, measurements: Measurement[]): T {
  const own = { ...s.own };
  const performance: Record<string, unknown> = { ...s.performance };
  const zones = { ...s.zones };
  const models: readonly string[] = MODEL_KINDS;
  const [before, after] = [s.measurements ?? [], measurements].map((ms) => new Map(ms.map((m) => [seriesKey(m), m])));
  for (const [key, m] of after) if (!before.has(key)) {
    if (m.kind === 'zones') own[key] = s.zones[m.metric!] ?? [];
    else if (models.includes(m.kind)) own[key] = performance[m.kind] as number | null;
  }
  for (const [key, m] of before) if (!after.has(key)) {
    const was = own[key];
    delete own[key];
    if (m.kind === 'zones') { if (Array.isArray(was) && was.length) zones[m.metric!] = was; else delete zones[m.metric!]; }
    else if (models.includes(m.kind)) performance[m.kind] = was === undefined ? DEFAULT_PERFORMANCE[m.kind as (typeof MODEL_KINDS)[number]] : was;
  }
  return withLatest({ ...s, performance: performance as unknown as PerformanceSettings, zones, measurements, own });
}

/** The entries with one added, or replacing the one of its value on its day. */
export const withMeasurement = (ms: Measurement[], m: Measurement): Measurement[] => byDay([...ms.filter((x) => !sameEntry(x, m)), m]);
/** The entries without one. */
export const withoutMeasurement = (ms: Measurement[], m: Measurement): Measurement[] => ms.filter((x) => !sameEntry(x, m));
