import { dayOf } from '@/lib/gear';
import { median } from '@/lib/stats';
import { effortOf } from './efforts';
import type { MarkerWeek } from './insights';
import type { LoadRow } from './models';
import type { LoadSummary } from './summary';

/**
 * VO2max estimated three ways (the author's request of 21 Nov 2026: "szacowanie VO2max z tempa i
 * tetna ... mozesz to zrobic"; ADR "Fitted model and VO2max estimates"), each named with its method.
 */

/**
 * Daniels and Gilbert's VDOT (1979) of a race: the oxygen cost of its speed over the fraction of
 * VO2max held for its duration, ml/kg/min.
 */
export function danielsVdot(distance: number, seconds: number): number {
  const t = seconds / 60;
  const v = distance / t;
  const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
  const fraction = 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  return vo2 / fraction;
}

/** The VDOT of each week, from the predicted 5 km of its fitness markers (the runner's own bests). */
export function vdotOverTime(weeks: MarkerWeek[]): { end: string; vdot: number | null }[] {
  return weeks.map((w) => {
    const p = w.predictions.find((x) => x.distance === 5000);
    return { end: w.end, vdot: p ? Math.round(danielsVdot(5000, p.seconds) * 10) / 10 : null };
  });
}

/** A run counts for the heart rate estimate when this long (s, past the warm-up) and this hard (fraction of the reserve). */
export const HR_VO2_MIN_SECONDS = 20 * 60;
export const HR_VO2_MIN_RESERVE = 0.5;

/**
 * VO2max from a run's pace and heart rate: the ACSM running equation on level ground
 * (VO2 = 0.2·v + 3.5 ml/kg/min, v in m/min) over the run's fraction of the heart rate reserve
 * (Swain 1997: %HRR ≈ %VO2R), both from the run past its warm-up (summary.ts, WARMUP) and the speed the
 * effort pace where the watch gives it. Null for a short or easy run, where the relation is loose. A
 * summary made before the steady part was kept reads the whole run.
 */
export function hrVo2max(s: LoadSummary, restHr: number, maxHr: number): number | null {
  const kept = s.steadyMoving !== undefined;
  const avgHr = kept ? s.steadyHr ?? null : s.avgHr;
  const speed = kept ? s.steadySpeed ?? null : s.ef !== null && s.avgHr !== null ? (s.ef * s.avgHr) / 60 : null;
  const moving = kept ? s.steadyMoving! : s.moving;
  if (speed === null || avgHr === null || moving < HR_VO2_MIN_SECONDS || maxHr <= restHr) return null;
  const reserve = (avgHr - restHr) / (maxHr - restHr);
  if (reserve < HR_VO2_MIN_RESERVE || reserve >= 1) return null;
  const vo2 = 0.2 * speed * 60 + 3.5;
  return Math.round(((vo2 - 3.5) / reserve + 3.5) * 10) / 10;
}

/** The heart rate estimate of each run that qualifies, in date order. */
export function hrVo2Runs(rows: LoadRow[], summaries: Record<string, LoadSummary>, restHr: number, maxHr: number, hrOf?: (startTime: string) => { restHr: number; maxHr: number | null }): { runId: string; startTime: string; vo2max: number }[] {
  return rows.flatMap((r) => {
    const s = summaries[r.id];
    // The heart rates that applied on the run's day (lib/settings/measurements), the maximum left to the runs falling back on `maxHr`.
    const h = hrOf?.(r.startTime);
    const v = s ? hrVo2max(s, h?.restHr ?? restHr, h?.maxHr ?? maxHr) : null;
    return v === null ? [] : [{ runId: r.id, startTime: r.startTime, vo2max: v }];
  }).sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/** Uth's estimate (2004): 15.3 × max HR ÷ resting HR, ml/kg/min; a population figure. */
export function uthVo2max(restHr: number, maxHr: number): number {
  return Math.round(((15.3 * maxHr) / restHr) * 10) / 10;
}

/**
 * The heart rate estimate now: the median of the runs of this many days up to `today` (the last of them
 * when left out). Up to today: after a break the estimate of the runs before it is no longer that of now.
 */
export const HR_VO2_MEDIAN_DAYS = 28;
export function hrVo2Now(perRun: { startTime: string; vo2max: number }[], today?: string): { value: number | null; runs: number } {
  if (!perRun.length) return { value: null, runs: 0 };
  const last = today ? new Date(`${today}T23:59:59`).getTime() : Date.parse(perRun[perRun.length - 1].startTime);
  const recent = perRun.filter((p) => { const at = Date.parse(p.startTime); return at > last - HR_VO2_MEDIAN_DAYS * 86_400_000 && at <= last; }).map((p) => p.vo2max);
  // Of two runs the value between them, to a tenth as each run's.
  const mid = median(recent);
  return { value: mid === null ? null : Math.round(mid * 10) / 10, runs: recent.length };
}

/** The shortest best a VDOT is read from, s (model's choice: 5 minutes; Daniels' tables start at 1500 m). */
export const VDOT_MIN_SECONDS = 300;

/**
 * The VDOT of each day with an all-out effort: the highest VDOT (Daniels) among the bests of
 * VDOT_MIN_SECONDS and more of the day's runs that were all-out by the heart rate held over them
 * (efforts.ts). A performance on the day it was run: the VDOT of the predicted 5 km is the best of
 * MARKER_DAYS days, which holds for weeks after a hard effort and so cannot show fatigue. None without a
 * maximum heart rate.
 */
export function effortVdots(rows: LoadRow[], summaries: Record<string, LoadSummary>, maxHr: number | null): { date: string; value: number }[] {
  if (!maxHr) return [];
  const by = new Map<string, number>();
  for (const r of rows) {
    const day = dayOf(r.startTime);
    for (const b of summaries[r.id]?.bests ?? []) {
      // i18n-ignore
      if (b.duration < VDOT_MIN_SECONDS || b.speed === null || effortOf(b.duration, b.speedHr, maxHr) !== 'allout') continue;
      const v = danielsVdot(b.speed * b.duration, b.duration);
      if (v > (by.get(day) ?? 0)) by.set(day, v);
    }
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, value: Math.round(v * 10) / 10 }));
}

/** What the fitted model takes for a performance: VO2max from heart rate, a mean per day; or the VDOT of the day's all-out efforts. */
export type Criterion = 'hr' | 'vdot';
export function performancesFor(criterion: Criterion, rows: LoadRow[], summaries: Record<string, LoadSummary>, restHr: number, maxHr: number | null, today: string, hrOf?: (startTime: string) => { restHr: number; maxHr: number | null }): { date: string; value: number }[] {
  if (criterion === 'vdot') return effortVdots(rows, summaries, maxHr).filter((p) => p.date <= today);
  if (!maxHr) return [];
  const by = new Map<string, number[]>();
  for (const r of hrVo2Runs(rows, summaries, restHr, maxHr, hrOf)) { const d = dayOf(r.startTime); (by.get(d) ?? by.set(d, []).get(d)!).push(r.vo2max); }
  return [...by].map(([date, vs]) => ({ date, value: vs.reduce((s, v) => s + v, 0) / vs.length }));
}
