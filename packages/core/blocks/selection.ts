import type { RunFile } from '@isostride/core/kernel';
import { workLaps } from './laps';
import { hrRecovery, lapEnd, rangeStats, windowsInRanges, type RangeStats, type ValueRanges } from './range';
import { secondsInRanges, windowSeriesOf, withSecondExtremes, type secondsOf } from './series';

/**
 * What the Run screen says of a selection of a run (a stretch of it, the values kept, or both), and the MCP server to an agent, by
 * the same figures: its statistics, the values of its distribution, the points of its relation, its laps one by one.
 */

/** A run second by second, as secondsOf gives it. */
export type Seconds = ReturnType<typeof secondsOf>;

/** The statistics of a selection, with the 10 s windows and the seconds its ranges of values keep (null: every one). */
export type Selection = RangeStats & { keep: boolean[] | null; secs: boolean[] | null };

/** The statistics of [from, to) s of a run, of the values kept: the means from the windows, the lowest and highest second by second, as the chart draws them. */
export function selectionOf(run: RunFile, seconds: Seconds, from: number, to: number, values: ValueRanges | null = null): Selection {
  const keep = windowsInRanges(run, values);
  const secs = secondsInRanges(seconds.series, seconds.x.length, values ?? {});
  const r = rangeStats(run, from, to, keep);
  return { ...r, keep, secs, metrics: withSecondExtremes(r.metrics, seconds.x, seconds.series, from, to, secs) };
}

/** Each metric's values over a selection, a value a second: what its distribution counts. */
export function selectedSeconds(seconds: Seconds, s: Selection): Record<string, number[]> {
  return Object.fromEntries(Object.entries(seconds.series).map(([k, ys]) => [k, ys.flatMap((v, i) => (v !== null && seconds.x[i] >= s.from && seconds.x[i] < s.to && (!s.secs || s.secs[i]) ? [v] : []))]));
}

/** The 10 s windows of a selection with a value of both metrics: the points of one against the other. */
export function selectedPairs(run: RunFile, series: ReturnType<typeof windowSeriesOf>, s: Selection, x: string, y: string): { x: number; y: number }[] {
  const { start } = run.windows;
  const half = (start.length > 1 ? start[1] - start[0] : 10) / 2;
  const [xs, ys] = [series[x] ?? [], series[y] ?? []];
  return start.flatMap((at, i) => {
    const [a, b, c] = [xs[i], ys[i], at + half];
    return a !== null && a !== undefined && b !== null && b !== undefined && c >= s.from && c < s.to && (!s.keep || s.keep[i]) ? [{ x: a, y: b }] : [];
  });
}

/** A lap of a selection: its index among the run's, whether the selection cuts it, whether it is work, each metric's value, and after a work lap how far the heart rate fell over the first minute, bpm. */
export interface SelectedLap { lap: number; part: boolean; work: boolean; values: (number | null)[]; recovery: number | null }

/**
 * The laps of a selection one by one: each metric's mean in each, or its end (the last 30 s). A lap the selection cuts by more than
 * a second (the run's last record ends a moment before its last lap) by the part in it, else whole by its own ends, so that its
 * values are the watch's; the work told from the whole run's laps, so that a selection of the reps keeps them work.
 */
export function selectedLaps(run: RunFile, s: Selection, metrics: readonly string[], { end = false, cut = true }: { end?: boolean; /** a stretch is selected: its ends may cut a lap */ cut?: boolean } = {}): SelectedLap[] {
  const work = workLaps(run.laps);
  return run.laps.flatMap((l, i) => {
    const [a, b] = [Math.max(l.start, s.from), Math.min(l.end, s.to)];
    if (b - a <= 1) return [];
    const part = cut && (a > l.start + 1 || b < lapEnd(run, l) - 1);
    const per = rangeStats(run, part ? a : l.start, part ? b : l.end, s.keep).metrics;
    return [{
      lap: i, part, work: work[i], values: metrics.map((m) => per[m]?.[end ? 'end' : 'avg'] ?? null),
      recovery: !work[i] && i > 0 && work[i - 1] ? hrRecovery(run, run.laps[i - 1].end, l.end) : null,
    }];
  });
}
