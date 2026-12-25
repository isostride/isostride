import { chartKeysOf } from '@isostride/core/blocks';
import type { MetricInfo, RunFile } from '@isostride/core/kernel';
import { metricView } from '@/components';
import { distanceUnit, msg, t } from '@isostride/core/i18n';

/**
 * The metrics of a run's chart and its lines for drawing, shared by the Run screen and its widget on
 * the Dashboard (Pin on every card that can be a widget, as the runner asked: the same widget there).
 */
export type WindowKey = string;

/** A metric of the run's chart: its names, unit, value and tick, the least range of its axis. */
export interface RunMetric {
  key: WindowKey;
  title: string;
  short: string;
  unit: string;
  format: (v: number) => string;
  tick: (v: number, d?: number) => string;
  minSpan: number;
  invert?: boolean;
  steps?: number[];
}

/** Pace in s/km as m:ss. */
export const mmss = (v: number) => { const r = Math.round(v); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
/** The known metrics in the order of the picker; the first four show by default; a run's others follow by name. */
const ORDER = ['speed', 'heartRate', 'cadence', 'groundContactTime', 'efficiency', 'effortPace', 'verticalOscillation', 'stepLength', 'power', 'legSpringStiffness', 'altitude'];
/** The run chart's own short names and notes of the known metrics. */
const SHORT: Record<string, string> = { heartRate: msg('HR'), groundContactTime: msg('GCT'), efficiency: msg('Effic.'), effortPace: msg('Effort'), verticalOscillation: msg('Vert. osc.'), stepLength: msg('Step'), legSpringStiffness: msg('LSS'), altitude: msg('Elev.') };
const UNIT: Record<string, () => string> = { efficiency: () => t('m per heartbeat, 1 min means'), effortPace: () => t('min/{unit}, grade-adjusted', { unit: distanceUnit() }) };

/** A metric of a run's chart, from the run's own metrics (their names and units as its file gives them). */
export function runMetric(key: WindowKey, catalog?: readonly MetricInfo[] | null): RunMetric {
  const v = metricView(key, catalog);
  return { key, title: v.title, short: SHORT[key] ? t(SHORT[key]) : v.short, unit: UNIT[key] ? UNIT[key]() : v.unit, format: v.fmt, tick: v.tick, minSpan: v.minSpan, invert: v.invert, steps: v.steps };
}

/** The metrics a run can show (requirement "Every metric offered everywhere"): the known ones in their order, then its others by name. */
export function runMetricsOf(run: RunFile): RunMetric[] {
  const keys = chartKeysOf(run);
  const known = ORDER.filter((k) => keys.includes(k));
  const others = keys.filter((k) => !known.includes(k)).map((k) => runMetric(k, run.metrics)).sort((a, b) => a.title.localeCompare(b.title));
  return [...known.map((k) => runMetric(k, run.metrics)), ...others];
}

/** The known metrics of the run chart, for links and saved views made before a run is read. */
export const METRICS: RunMetric[] = ORDER.map((k) => runMetric(k));

/**
 * The metrics drawn of a run: those chosen, when it has any of them, else the usual ones it has, else its first. The choice may come
 * from another run, whose metrics (a video's) this one lacks.
 */
export function slotsFor(run: RunFile, chosen: (WindowKey | null)[], usual: (WindowKey | null)[]): (WindowKey | null)[] {
  const measured = (k: string) => !!run.samples.values[k]?.some((v) => v !== null);
  // i18n-ignore: metrics' keys
  const has = chartKeysOf(run).filter((k) => (k === 'efficiency' && !(k in run.samples.values) ? measured('speed') && measured('heartRate') : measured(k)));
  if (!has.length || chosen.some((k) => k !== null && has.includes(k))) return chosen;
  const those = usual.map((k) => (k !== null && has.includes(k) ? k : null));
  return those.some((k) => k !== null) ? those : usual.map((_, i) => (i ? null : has[0]));
}
