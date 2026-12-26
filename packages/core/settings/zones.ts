import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';
import { isPace, metricInfo, type Direction, type MetricInfo, minSec } from '@isostride/core/kernel';
import { DEFAULT_PERFORMANCE, parsePerformance, type PerformanceSettings } from './performance';
import { fromPace, toPace } from '@isostride/core/i18n';
import { parseMeasurements, parseOwn, withLatest, type MeasurementsPart } from './measurements';

/**
 * The zones of the runner's metrics (the runner sets their ranges in Settings): the boundaries between
 * zones of each metric, in the unit the run chart draws it (pace in s/km), kept in
 * user/settings.json. Z1 is the easiest zone: the lowest values, for pace the slowest.
 */

/** A metric that can have zones: its key on the run chart, its name, unit, and whether it is a pace. */
export interface ZoneMetric {
  key: string;
  title: string;
  unit: string;
  /** given and shown as m:ss per km; a higher zone is a lower number */
  pace?: boolean;
}

/** The order of the known metrics in Settings; the folder's other metrics follow by name. */
const ZONE_ORDER = ['heartRate', 'speed', 'cadence', 'power', 'groundContactTime', 'verticalOscillation', 'stepLength', 'efficiency', 'effortPace', 'legSpringStiffness', 'altitude'];

/**
 * The metrics that can have zones: every metric of the folder's runs but the temperature
 * (requirement "Every metric offered everywhere"), the known ones first.
 */
export function zoneMetricsOf(catalog: readonly MetricInfo[]): ZoneMetric[] {
  const keys = catalog.map((m) => m.key).filter((k) => k !== 'temperature');
  const known = ZONE_ORDER.filter((k) => keys.includes(k));
  const others = keys.filter((k) => !known.includes(k)).sort((a, b) => metricInfo(a, catalog).name.localeCompare(metricInfo(b, catalog).name));
  return [...known, ...others].map((key) => {
    const m = metricInfo(key, catalog);
    return { key, title: m.name, unit: m.unit, ...(m.display === 'pace' ? { pace: true } : {}) };
  });
}

const PACES = { has: (metric: string) => isPace(metric) };

export interface SettingsFile extends MeasurementsPart {
  schemaVersion: 1;
  /** by metric key: the boundaries between its zones, from Z1 up */
  zones: Record<string, number[]>;
  /** the performance model: how a run's load is computed and how fitness and fatigue follow it */
  performance: PerformanceSettings;
  /** by metric key: which way is better, where the runner set it (requirement "Metric direction set by the runner") */
  directions?: Record<string, Exclude<Direction, 'neutral'>>;
  /** true when no settings were saved and the default zones apply (not written) */
  defaults?: boolean;
  /**
   * The foot pod's speed and distance corrected by its error against the GPS (requirement "Foot pod correction in
   * Settings"); off when left out. A change rebuilds the runs from the FIT files.
   */
  podCorrection?: boolean;
}

/**
 * The zones that apply until the runner saves their own, for trying the app (default zones
 * to test with): heart rate at 60–90 % of a maximum of 190, common pace and cadence zones;
 * then (defaults for the running form too, such as vertical oscillation and ground contact) the
 * ground contact time and the vertical oscillation in the five bands of Garmin's running dynamics,
 * drawn from many runners (ground contact under 218, 218–248, 249–277, 278–308, over 308 ms; vertical
 * oscillation under 6.4, 6.4–8.1, 8.2–9.7, 9.8–11.5, over 11.5 cm).
 */
export const DEFAULT_ZONES: Record<string, number[]> = {
  heartRate: [114, 133, 152, 171],
  speed: [360, 315, 285, 255],
  cadence: [160, 170, 180],
  groundContactTime: [218, 249, 278, 309],
  verticalOscillation: [64, 82, 98, 116],
};

/** Boundaries in zone order: finite and distinct, ascending, or descending for a pace (Z1 the slowest). */
export function sortBoundaries(metric: string, values: number[]): number[] {
  const unique = [...new Set(values.filter((v) => Number.isFinite(v) && v > 0))];
  return unique.sort((a, b) => (PACES.has(metric) ? b - a : a - b));
}

/** The zone of a value, 0 for Z1: a value on a boundary belongs to the zone above it. */
export function zoneOf(metric: string, boundaries: number[], value: number): number {
  return PACES.has(metric) ? boundaries.filter((b) => value <= b).length : boundaries.filter((b) => value >= b).length;
}

/** The ranges of the zones, Z1 first, in the metric's numbers (lo below hi); open ends are null. */
export function zoneRanges(metric: string, boundaries: number[]): { lo: number | null; hi: number | null }[] {
  const asc = [...boundaries].sort((a, b) => a - b);
  const ranges = [null, ...asc].map((lo, i) => ({ lo, hi: i < asc.length ? asc[i] : null }));
  return PACES.has(metric) ? ranges.reverse() : ranges;
}

/**
 * The colour of zone i of n, wherever zones are drawn (the runner asked for zone colours
 * running from green to red): the ramp of the route's map (tokens --heat-1 to
 * --heat-6), Z1 green, five zones ending on red, six on dark red.
 */
const ZONE_STEPS: Record<number, number[]> = { 1: [0], 2: [0, 4], 3: [0, 2, 4], 4: [0, 2, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };
/** The step of the ramp (0 green to 5 dark red) of zone i of n. */
export const zoneStep = (i: number, n: number): number => (ZONE_STEPS[Math.min(Math.max(n, 1), 6)])[Math.max(0, Math.min(i, Math.min(n, 6) - 1))];
/** The colour of zone i of n, a CSS value. */
// i18n-ignore
export const zoneColor = (i: number, n: number): string => `var(--heat-${zoneStep(i, n) + 1})`;
/** The colour of zone i of n mixed with the surface, `percent` of it: a wash under a chart, a chip, a bar. */
// i18n-ignore
export const zoneTint = (i: number, n: number, percent: number): string => `color-mix(in srgb, ${zoneColor(i, n)} ${percent}%, var(--surface))`;

/**
 * Pace zones from the threshold pace (the critical speed, s/km), as Friel's run zones: Z1 slower than
 * 129 % of it, Z2 to 114 %, Z3 to 106 %, Z4 to 99 %, Z5 faster; boundaries as paces, the slowest first.
 */
export function zonesFromPace(threshold: number): number[] {
  return [1.29, 1.14, 1.06, 0.99].map((f) => Math.round(threshold * f));
}

/** Power zones from the critical power, as Stryd's: easy under 80 %, moderate to 90 %, threshold to 100 %, interval to 115 %, repetition above. */
export function zonesFromPower(cp: number): number[] {
  return [0.8, 0.9, 1, 1.15].map((f) => Math.round(cp * f));
}

/** Heart rate zones from the maximum heart rate: boundaries at 60, 70, 80 and 90 % of it. */
export function zonesFromMaxHr(max: number): number[] {
  return [0.6, 0.7, 0.8, 0.9].map((f) => Math.round(max * f));
}

/** "5:30" as 330 s, "160" as 160; null for anything else. */
function parseOne(text: string, pace: boolean): number | null {
  const t = text.trim();
  if (pace) {
    const m = t.match(/^(\d{1,2}):([0-5]\d)$/);
    // Typed per km or per mile, in the units chosen (requirement "Units chosen"); kept in s/km.
    return m ? fromPace(Number(m[1]) * 60 + Number(m[2])) : null;
  }
  const v = Number(t);
  return t !== '' && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * The boundaries the runner typed, separated by commas, semicolons or spaces (pace as m:ss); null if one
 * does not read. A comma is the decimal sign where it cannot be a separator: with semicolons between the
 * boundaries ("9,5; 10,5"), or in each of several boundaries set apart by spaces ("9,5 10,5"). Split at
 * every comma, a Polish "9,5; 10,5; 11,5" was saved as the zones 5, 9, 10, 11 without a word (a review
 * found it).
 */
export function parseBoundaries(metric: string, text: string): number[] | null {
  const pace = PACES.has(metric);
  const spaced = text.trim().split(/\s+/).filter((p) => p !== '');
  // Never in a pace (m:ss has no decimals); a comma not between two digits separates as ever.
  const decimalComma = !pace && (text.includes(';') || (spaced.length > 1 && spaced.every((p) => /^\d+,\d+$/.test(p))));
  const parts = (decimalComma ? text.replace(/(\d),(?=\d)/g, '$1.') : text).split(/[\s,;]+/).filter((p) => p !== '');
  const values = parts.map((p) => parseOne(p, pace));
  return values.every((v): v is number => v !== null) ? sortBoundaries(metric, values) : null;
}

/** Boundaries as the runner types them: between commas, or between semicolons when one has decimals (a comma may then be its decimal sign). */
export function formatBoundaries(metric: string, boundaries: number[]): string {
  const decimals = !PACES.has(metric) && boundaries.some((b) => !Number.isInteger(b));
  return boundaries.map((b) => (PACES.has(metric) ? minSec(toPace(b)) : String(b))).join(decimals ? '; ' : ', ');
}

export async function readSettings(folder: DataFolder): Promise<SettingsFile> {
  const file = await readJson<Partial<SettingsFile>>(folder, PATHS.settings);
  // No file, or one that holds only the performance model: the default zones apply.
  const directions = parseDirections(file?.directions);
  // The current values are those of the latest measurements (core/settings/measurements).
  if (file === null || file.zones === undefined) return withLatest<SettingsFile>({ schemaVersion: 1, zones: structuredClone(DEFAULT_ZONES), performance: file ? parsePerformance(file.performance) : { ...DEFAULT_PERFORMANCE }, directions, defaults: true, ...measurementsOf(file), ...ownOf(file), ...podOf(file) });
  const zones: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(file?.zones ?? {})) {
    if (!Array.isArray(v)) continue;
    const b = sortBoundaries(k, v.map(Number));
    if (b.length) zones[k] = b;
  }
  return withLatest<SettingsFile>({ schemaVersion: 1, zones, performance: parsePerformance(file.performance), directions, ...measurementsOf(file), ...ownOf(file), ...podOf(file) });
}

/** The foot pod's correction a file holds, when it is on. */
const podOf = (file: Partial<SettingsFile> | null): { podCorrection?: true } => (file?.podCorrection === true ? { podCorrection: true } : {});

/** The measurements and changes a file holds (core/settings/measurements), when it holds any. */
function measurementsOf(file: Partial<SettingsFile> | null): Pick<MeasurementsPart, 'measurements'> {
  const measurements = parseMeasurements(file?.measurements, sortBoundaries);
  return measurements.length ? { measurements } : {};
}

/** The values of before the first measurements a file holds, when it holds any. */
function ownOf(file: Partial<SettingsFile> | null): Pick<MeasurementsPart, 'own'> {
  const own = parseOwn(file?.own, sortBoundaries);
  return Object.keys(own).length ? { own } : {};
}

/** The directions the runner set: only higher or lower, by metric key. */
function parseDirections(v: unknown): Record<string, 'higher' | 'lower'> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(Object.entries(v).filter(([, d]) => d === 'higher' || d === 'lower')) as Record<string, 'higher' | 'lower'>;
}

/**
 * True when the runs' index lacks the Log's values of their days (core/context joins them) though the Log
 * holds one: an index written by a version before them; the context is then joined again when the app
 * opens. With a value entered, every run carries it (before the first entry, the first holds).
 */
export async function logLacking(folder: DataFolder, runs: { measured?: unknown }[]): Promise<boolean> {
  if (runs.some((r) => r.measured)) return false;
  return (await readSettings(folder)).measurements?.some((m) => m.kind !== 'zones' && typeof m.value === 'number') ?? false;
}

/**
 * Writes the settings; without `zones` the file holds no zones of the runner's, and the defaults go on applying.
 * The measurements are written as given; not named, they stay as they are in the file.
 */
export async function writeSettings(folder: DataFolder, file: Omit<SettingsFile, 'performance' | 'zones'> & { zones?: Record<string, number[]>; performance?: PerformanceSettings }): Promise<void> {
  // The directions, the measurements and the foot pod's correction kept as they are when the caller does not give them (the zones or the model saved alone).
  const was = file.directions === undefined || file.measurements === undefined || file.own === undefined || file.podCorrection === undefined ? await readJson<Partial<SettingsFile>>(folder, PATHS.settings) : null;
  const directions = parseDirections(file.directions ?? was?.directions);
  const measurements = measurementsOf(file.measurements !== undefined ? file : was);
  const own = ownOf(file.own !== undefined ? file : was);
  // Metrics with no zones are dropped, so the file holds only what the runner entered.
  const zones = file.zones && Object.fromEntries(Object.entries(file.zones).map(([k, v]) => [k, sortBoundaries(k, v)] as const).filter(([, v]) => v.length));
  // The foot pod's correction kept as it is when the caller does not name it.
  const pod = podOf(file.podCorrection !== undefined ? file : was);
  await writeJson(folder, PATHS.settings, { schemaVersion: 1, ...(zones ? { zones } : {}), performance: parsePerformance(file.performance), ...(Object.keys(directions).length ? { directions } : {}), ...measurements, ...own, ...pod });
}
