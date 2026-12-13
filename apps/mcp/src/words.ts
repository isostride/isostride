import type { RangeStats } from '@isostride/core/blocks';
import { isPace, metricInfo, minSec, type IndexedRun, type MetricInfo } from '@isostride/core/kernel';
import type { FormDay } from '@isostride/core/load';
import { isRepeat, type Anchors, type Planned, type Workout, estimate } from '@isostride/core/plan';
import { estimateText, stepsLine, loadUnit } from '@isostride/core/planner';

/** The figures as the tools say them: rounded to what they are worth, with their units in the names of the fields. */

export const round = (v: number | null | undefined, digits = 0): number | null => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(digits)) : null);
/** A time as h:mm:ss or m:ss. */
export const clock = (s: number | null | undefined): string | null => {
  if (typeof s !== 'number' || !Number.isFinite(s)) return null;
  const r = Math.round(s);
  return r >= 3600 ? `${Math.floor(r / 3600)}:${String(Math.floor((r % 3600) / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}` : minSec(r);
};
/** A pace of s/km as "5:06 /km". */
export const paceOf = (secPerKm: number | null | undefined): string | null => (typeof secPerKm === 'number' && Number.isFinite(secPerKm) && secPerKm > 0 ? `${minSec(secPerKm)} /km` : null);
/** A speed, m/s, as a pace. */
export const paceOfSpeed = (speed: number | null | undefined): string | null => (speed ? paceOf(1000 / speed) : null);
/** The fields with a value only. */
export function kept<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))) as Partial<T>;
}

/** A metric's value in its unit: a pace as m:ss /km (its values s/km), another to the decimals it needs. */
export function metricText(key: string, v: number | null | undefined, catalog?: readonly MetricInfo[]): string | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (isPace(key, catalog)) return paceOf(v);
  const unit = metricInfo(key, catalog).unit;
  const digits = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
  return `${round(v, digits)}${unit ? ` ${unit}` : ''}`;
}

/** A run in one row. */
export function runRow(r: IndexedRun) {
  return kept({
    id: r.id, start: localTime(r.startTime), title: r.title, distance_km: round(r.distance / 1000, 2), time: clock(r.duration), pace: paceOfSpeed(r.avgSpeed), heart_rate: round(r.avgHeartRate),
    load: round(r.load), form_that_morning: round(r.form), workout_type: r.workoutType, form_focus: r.techniqueCue, tags: r.tags && Object.keys(r.tags).length ? r.tags : null,
    shoes: r.shoes, temperature_c: round(r.temperature), laps: r.laps > 1 ? r.laps : null, note: r.note,
  });
}

/** A time of the runner's, yyyy-mm-dd hh:mm in the time of this computer, as the runs' days are counted. */
export function localTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The statistics of a run or of a part of it: its totals, and each metric's average, minimum and maximum. */
export function rangeRow(s: RangeStats, catalog: readonly MetricInfo[]) {
  const pace = s.distance && s.moving ? s.moving / (s.distance / 1000) : null;
  return kept({
    from_s: round(s.from), to_s: round(s.to), moving_time: clock(s.moving), distance_km: round((s.distance ?? 0) / 1000, 2), pace: paceOf(pace),
    ascent_m: round(s.ascent), descent_m: round(s.descent), hr_drift_percent: round(s.decoupling, 1),
    metrics: Object.fromEntries(Object.entries(s.metrics).map(([k, m]) => [k, kept({ name: metricInfo(k, catalog).name, avg: metricText(k, m!.avg, catalog), min: metricText(k, m!.min, catalog), max: metricText(k, m!.max, catalog) })])),
  });
}

export const formRow = (d: FormDay | null) => (d ? { day: d.date, load: round(d.load), fitness: round(d.fitness, 1), fatigue: round(d.fatigue, 1), form: round(d.form, 1), acute_chronic_ratio: round(d.acwr, 2) } : null);

/** A workout: what it comes to by the runner's values, its steps in a line, and in full when asked. */
export function workoutRow(w: Workout, anchors: Anchors, full = false) {
  return kept({
    id: w.id, name: w.name, sport: w.sport, estimate: w.sections.length ? estimateText(estimate(w, anchors), loadUnit(anchors)) : w.minutes ? `${w.minutes} min` : null,
    steps: stepsLine(w), description: w.description, ...(full ? { sections: w.sections, minutes: w.minutes } : {}), on_coros: w.coros ? true : null,
  });
}
export const plannedRow = (p: Planned, anchors: Anchors, full = false) => ({ id: p.id, day: p.day, ...(p.applied ? { from_plan: p.applied } : {}), workout: workoutRow(p.workout, anchors, full) });

/** The steps of a workout counted, for what is said of it. */
export const stepCount = (w: Workout): number => w.sections.reduce((n, s) => n + (isRepeat(s) ? s.steps.length : 1), 0);

/** A table as CSV: the same fields once, in the head. */
export function csv(rows: Record<string, unknown>[]): string {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
}
