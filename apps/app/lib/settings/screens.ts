import { PATHS, readJson, writeJson, type DataFolder } from '@/lib/fs';
import { msg } from '@/lib/i18n';

/**
 * What the screens show, as the runner set it in Settings, Screens (the runner's "w settings chce zakladke
 * screens .... i w niej kategoria run w ktorej bede mogl configurowac co ma byc wyswietlane", 1 Dec 2026):
 * the figures of a run's statistics, in their order; kept in the data folder (user/screens.json), as the
 * Dashboard's tiles are.
 */

/**
 * A figure of a run's statistics: of the whole run with nothing selected, of the selection with one ("chce aby
 * wszystko bylo na dole... jesli nie ma selection to statystyki sa z biegu jesli jest selection to z selection").
 */
export type RunFigure = 'distance' | 'moving' | 'time' | 'pace' | 'heartRate' | 'maxHeartRate' | 'elevation' | 'hrDrift' | 'efficiency' | 'cadence' | 'power' | 'load' | 'form' | 'laps' | 'share';

export interface FigureInfo<K extends string> {
  key: K;
  /** its name, shown with t() */
  name: string;
  /** the metric of a segment it is, compared on the Compare screen (the runner's "te statystyki tez powinny byc gotowe do porownania w modelu analizy") */
  metric?: string;
  /** shown only for the whole run (the run's load), or only for a selection (its laps, its share of the run) */
  only?: 'run' | 'selection';
}

/** The figures a run's statistics can show, in the order offered. */
export const RUN_FIGURES: FigureInfo<RunFigure>[] = [
  { key: 'distance', name: msg('distance') },
  { key: 'moving', name: msg('moving time') },
  { key: 'time', name: msg('time') },
  { key: 'pace', name: msg('average pace'), metric: 'speed' },
  { key: 'heartRate', name: msg('average heart rate'), metric: 'heartRate' },
  { key: 'maxHeartRate', name: msg('max heart rate') },
  { key: 'elevation', name: msg('elevation') },
  { key: 'hrDrift', name: msg('heart rate drift'), metric: 'hrDrift' },
  { key: 'efficiency', name: msg('efficiency'), metric: 'efficiency' },
  { key: 'cadence', name: msg('average cadence'), metric: 'cadence' },
  { key: 'power', name: msg('average power'), metric: 'power' },
  { key: 'load', name: msg('load'), only: 'run' },
  { key: 'form', name: msg('form that morning'), only: 'run' },
  { key: 'laps', name: msg('laps'), only: 'selection' },
  { key: 'share', name: msg('of the run'), only: 'selection' },
];

/** The statistics with nothing set: those the head and the selection showed before, HR drift among them. */
export const DEFAULT_RUN_FIGURES: RunFigure[] = ['distance', 'moving', 'time', 'pace', 'heartRate', 'elevation', 'hrDrift', 'load', 'form', 'laps', 'share'];

export interface ScreensFile {
  /** the figures of a run's statistics, in their order */
  run: RunFigure[];
  /**
   * The width of a bin of each metric's distribution on Compare (the runner's "daj do ustawien w settings"), in the metric's
   * own unit (a pace s/km); a metric left out bins by its zones (Auto).
   */
  bins: Record<string, number>;
  /** the two colours of Compare's heatmap, its fewest and its most (the runner's "heatmapa powinna byc 2 kolorowa... ustawiana w settingsach") */
  heat: HeatScale;
}

/** A heatmap's two colours: of a cell of the fewest points and of the most, between them mixed. A theme's token or a colour #rrggbb. */
export interface HeatScale {
  low: string;
  high: string;
}

/** The scales offered, of the theme's tokens (they follow light and dark); the first the default. */
export const HEAT_SCALES: { key: string; name: string; scale: HeatScale }[] = [
  { key: 'warm', name: msg('Yellow to red'), scale: { low: 'var(--heat-3)', high: 'var(--heat-6)' } },
  { key: 'traffic', name: msg('Green to red'), scale: { low: 'var(--heat-2)', high: 'var(--heat-5)' } },
  { key: 'accent', name: msg('Pale to the main colour'), scale: { low: 'var(--accent-soft)', high: 'var(--accent)' } },
  { key: 'cool', name: msg('Green to blue'), scale: { low: 'var(--heat-2)', high: 'var(--series-1)' } },
];
export const DEFAULT_HEAT: HeatScale = HEAT_SCALES[0].scale;

const COLOUR_OF_SCALE = /^(#[0-9a-fA-F]{6}|var\(--[\w-]+\))$/;
/** The scale kept: two colours each a token or #rrggbb; else the default. */
export function parseHeat(v: unknown): HeatScale {
  const h = v as Partial<HeatScale> | null;
  return h && typeof h.low === 'string' && typeof h.high === 'string' && COLOUR_OF_SCALE.test(h.low) && COLOUR_OF_SCALE.test(h.high) ? { low: h.low, high: h.high } : { ...DEFAULT_HEAT };
}

/** The widths of a bin with nothing set: a beat of heart rate, a watt of power (the runner's "tetno co 1 uderzenie, moc co 1 wat"). */
export const DEFAULT_BINS: Record<string, number> = { heartRate: 1, power: 1 };

/** The widths kept: each a positive number; none given, the default. */
export function parseBins(v: unknown): Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ...DEFAULT_BINS };
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] > 0));
}

/** Raised when the runner saves the screens in Settings: a run shown reads them again. */
export const SCREENS_CHANGED = 'isostride:screens';

/** The figures kept: known ones, each once, in the order given; none given, the default. */
export function parseFigures<K extends string>(v: unknown, all: readonly FigureInfo<K>[], defaults: readonly K[]): K[] {
  if (!Array.isArray(v)) return [...defaults];
  return [...new Set(v.filter((k): k is K => all.some((f) => f.key === k)))];
}
export const parseRunFigures = (v: unknown): RunFigure[] => parseFigures(v, RUN_FIGURES, DEFAULT_RUN_FIGURES);

/** The statistics as the folder keeps them, under "stats". */
export async function readScreens(folder: DataFolder): Promise<ScreensFile> {
  const file = await readJson<{ stats?: unknown; bins?: unknown; heat?: unknown }>(folder, PATHS.screens);
  return { run: parseRunFigures(file?.stats), bins: parseBins(file?.bins), heat: parseHeat(file?.heat) };
}

export async function writeScreens(folder: DataFolder, file: ScreensFile): Promise<void> {
  await writeJson(folder, PATHS.screens, { stats: parseRunFigures(file.run), bins: parseBins(file.bins), heat: parseHeat(file.heat) });
}
