import { PERFORMANCE_RANGES, type PerformanceSettings } from './performance';

/**
 * The runner's values over time as a log of measurements and changes (the runner's "jak zmienie dzisiaj
 * to wszystko sie zmieni historycznie?", then "kalendarz ... z zaznaczonymi pomiarami/zmianami ... kazdy
 * mozna usunac, dodac"): each entry sets one value on one day, the resting heart rate measured, the
 * maximum from a test, the threshold pace, the critical power, or the zones of one metric. A value holds
 * from its entry's day until the next entry of the same value; before the first, the first holds (nothing
 * earlier is known). A value with no entry is the settings' own on every day. The settings' current values
 * are those of the latest entries (readSettings keeps them so), so the rest of the app reads them as ever.
 * The load model, the sex, the time constants and the thresholds of the checks are the runner's choices,
 * not measurements: they apply throughout.
 */

/**
 * What an entry sets: the values of the models (the heart rates, the thresholds), what else the runner
 * measures of themself ("dodaj do pomiarow vo2max - LT threshold .... itp": the VO2max of a lab or a test,
 * the heart rates of the lactate threshold, LT2, and of the aerobic threshold, LT1, the body weight), or
 * the zones of a metric.
 */
export type MeasureKind = 'restHr' | 'maxHr' | 'lthr' | 'aerobicHr' | 'thresholdPace' | 'thresholdPower' | 'vo2max' | 'weight' | 'zones';
export const MEASURE_KINDS: MeasureKind[] = ['restHr', 'maxHr', 'lthr', 'aerobicHr', 'thresholdPace', 'thresholdPower', 'vo2max', 'weight', 'zones'];
/** The values the models rest on, kept in the performance settings too (their latest, by readSettings). */
export const MODEL_KINDS = ['restHr', 'maxHr', 'thresholdPace', 'thresholdPower'] as const;
/** The values measured beside them: none until the runner measures one. */
export const OTHER_KINDS = ['lthr', 'aerobicHr', 'vo2max', 'weight'] as const;
/** A value an entry may leave to the runs (null): the maximum heart rate, the thresholds. */
export const FROM_RUNS: readonly MeasureKind[] = ['maxHr', 'thresholdPace', 'thresholdPower'];
/** The range a measured value may lie in: bpm, s/km, W, ml/kg/min, kg. */
export const MEASURE_RANGES: Record<Exclude<MeasureKind, 'zones'>, readonly [number, number]> = {
  restHr: PERFORMANCE_RANGES.restHr, maxHr: PERFORMANCE_RANGES.maxHr, thresholdPace: PERFORMANCE_RANGES.thresholdPace, thresholdPower: PERFORMANCE_RANGES.thresholdPower,
  lthr: [80, 230], aerobicHr: [70, 220], vo2max: [15, 95], weight: [25, 250],
};

/** What a metric's zones may be shares of (the runner's "polacz strefy metryk z pomiarami"): a measurement of the calendar. */
export type ZoneAnchor = 'maxHr' | 'hrReserve' | 'lthr' | 'thresholdPace' | 'thresholdPower';
/** Zones as shares of a measurement, in %, Z1 up: their boundaries follow it, day by day. */
export interface ZoneRule { of: ZoneAnchor; shares: number[] }
/** A metric's zones: their boundaries, or shares of a measurement. */
export type ZoneDef = number[] | ZoneRule;
export const isRule = (v: unknown): v is ZoneRule => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The metrics whose zones change with the runner's fitness, kept in the Log as measurements, each holding
 * from its day ("jesli teraz w logu mozna ustawic strefy to chce je usunac z metryk z settings ... zostaw
 * tylko te ktore sa standardowe - czas kontaktu z podlozem itp .. czyli obiektywne niezaleznie od formy"):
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
const pad = (n: number) => String(n).padStart(2, '0');
/** A day in the local time of the device, YYYY-MM-DD, as the runs' days are counted. */
export function dayOfTime(startTime: string): string {
  const d = new Date(startTime);
  if (Number.isNaN(d.getTime())) return startTime.slice(0, 10);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** Today, in the local time of the device. */
export const today = (): string => dayOfTime(new Date().toISOString());
/** The day `n` days after `day` (before it when negative). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
    if (typeof o.day !== 'string' || !DAY_RE.test(o.day) || !MEASURE_KINDS.includes(o.kind as MeasureKind)) continue;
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
  const num = <K extends Exclude<MeasureKind, 'zones'>>(k: K): RunnerValues[K] => {
    const m = holding(ms, k, day);
    return (m ? m.value : current[k]) as RunnerValues[K];
  };
  const held = {
    restHr: num('restHr'), maxHr: num('maxHr'), thresholdPace: num('thresholdPace'), thresholdPower: num('thresholdPower'),
    lthr: num('lthr'), aerobicHr: num('aerobicHr'), vo2max: num('vo2max'), weight: num('weight'),
  };
  const zones = { ...current.zones };
  for (const metric of new Set(ms.filter((m) => m.kind === 'zones').map((m) => m.metric!))) {
    const v = holding(ms, `zones:${metric}`, day)!.value as ZoneDef;
    // Shares of a measurement: by the measurement of that day; without it, the zones as they are now.
    zones[metric] = isRule(v) ? resolveRule(v, held) ?? current.zones[metric] ?? [] : v;
  }
  return { ...held, zones };
}

/** The values a run is computed by, for lib/load: by the day of its start. */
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

/** The entries with one added, or replacing the one of its value on its day. */
export const withMeasurement = (ms: Measurement[], m: Measurement): Measurement[] => byDay([...ms.filter((x) => !sameEntry(x, m)), m]);
/** The entries without one. */
export const withoutMeasurement = (ms: Measurement[], m: Measurement): Measurement[] => ms.filter((x) => !sameEntry(x, m));

/** The definition of a metric's zones now: the latest entry's, else the settings' boundaries. */
export function zoneDefNow(s: Settings, metric: string): ZoneDef {
  const last = seriesOf(s.measurements ?? [], `zones:${metric}`).at(-1);
  return last ? (last.value as ZoneDef) : s.zones[metric] ?? [];
}

/** What a save in Settings changes: the values given; those left out stay as they are. */
export interface ValueChanges {
  restHr?: number;
  maxHr?: number | null;
  thresholdPace?: number | null;
  thresholdPower?: number | null;
  /** by metric: its zones, boundaries or shares of a measurement */
  zones?: Record<string, ZoneDef>;
}

/**
 * The entries after values changed in Settings are saved to hold from `appliesFrom`. A value with no entry
 * yet keeps what it was for the runs before the day: an entry of the old value on the first run's day
 * (unless it was a default, never the runner's: then the new value holds on every day, with no entry).
 * 'start': on every day, the value's entries dropped and the settings' value then holding throughout;
 * zones as shares of a measurement, which the settings cannot hold, one entry on the first run's day.
 */
export function measurementsAfterSave(before: Settings, next: ValueChanges, appliesFrom: string | 'start', firstRunDay: string | null): Measurement[] {
  let ms = before.measurements ?? [];
  const day = appliesFrom === 'start' ? firstRunDay ?? today() : appliesFrom;
  const changed: { now: Measurement; was: Measurement }[] = [];
  for (const k of ['restHr', 'maxHr', 'thresholdPace', 'thresholdPower'] as const) {
    const v = next[k];
    if (v !== undefined && v !== before.performance[k]) changed.push({ now: { day, kind: k, value: v }, was: { day, kind: k, value: before.performance[k] } });
  }
  for (const [metric, def] of Object.entries(next.zones ?? {})) {
    const old = zoneDefNow(before, metric);
    if (JSON.stringify(old) !== JSON.stringify(def)) changed.push({ now: { day, kind: 'zones', metric, value: def }, was: { day, kind: 'zones', metric, value: before.zones[metric] ?? [] } });
  }
  for (const { now, was } of changed) {
    const key = seriesKey(now);
    if (appliesFrom === 'start') {
      ms = ms.filter((m) => seriesKey(m) !== key);
      if (isRule(now.value)) ms = withMeasurement(ms, now);
      continue;
    }
    // The defaults (zones never saved, a model never confirmed) were not the runner's: nothing of them is kept, and a value
    // with no entry yet holds on every day, as the settings' own (shares of a measurement, which the settings cannot hold, an entry).
    const fromDefaults = now.kind === 'zones' ? !!before.defaults : !before.performance.confirmed;
    if (!seriesOf(ms, key).length && fromDefaults) {
      if (isRule(now.value)) ms = withMeasurement(ms, { ...now, day: firstRunDay ?? now.day });
      continue;
    }
    if (!seriesOf(ms, key).length && firstRunDay && firstRunDay < appliesFrom) ms = withMeasurement(ms, { ...was, day: firstRunDay });
    ms = withMeasurement(ms, now);
  }
  return byDay(ms);
}
