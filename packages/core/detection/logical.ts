import type { BlockStart } from '@isostride/core/blocks';
import { metricSeries, sampleHold, type IndexedRun, type Lap, type RunFile } from '@isostride/core/kernel';
import { fastestFragment } from '@isostride/core/blocks';
import { startKind, stopTimes } from './instance';
export { effortName, fastestFragment, followsPattern, patternKey, patternName, patternOf, tagName } from '@isostride/core/blocks';

/**
 * Logical blocks, independent of the route (the author's choice): an effort
 * (time trial) of a set distance or duration, the main effort of a run tagged with a workout
 * type, and the effort laps of runs that follow one lap pattern (a COROS test, a planned workout).
 */

/**
 * An effort is at least this much faster than the runner's usual pace (model's choice: on the
 * author's runs 15 % keeps the time trials, tempo runs and interval sets, and leaves the easy runs).
 */
export const EFFORT_GAIN = 0.15;
/** The usual pace is that of the runs of this many days up to the run's start, its own included. */
export const USUAL_DAYS = 90;
/** Runs shorter than this (a warm-up of its own, a stride) do not make the usual pace. */
const USUAL_MIN_SECONDS = 600;
const DAY = 86_400_000;

/**
 * The runner's usual speed at each run (m/s): the median of the average speeds of the runs of the
 * USUAL_DAYS days up to its start, its own included; null when there is none of USUAL_MIN_SECONDS.
 *
 * An effort was judged against the rest of its own run, and a time trial recorded as a file of its own,
 * the warm-up and the cool-down in others, had no slower rest: it was no effort, and the cool-down after
 * it, slow but slower still at its start, was one (the author's 25 min time trial, 8 Dec 2026).
 */
export function usualSpeeds(rows: Pick<IndexedRun, 'id' | 'startTime' | 'distance' | 'duration'>[]): Map<string, number | null> {
  const timed = rows.map((r) => ({ id: r.id, at: Date.parse(r.startTime), speed: r.duration >= USUAL_MIN_SECONDS && r.distance > 0 ? r.distance / r.duration : null })).sort((a, b) => a.at - b.at);
  const out = new Map<string, number | null>();
  let first = 0;
  timed.forEach((r, k) => {
    while (timed[first].at <= r.at - USUAL_DAYS * DAY) first++;
    const speeds = timed.slice(first, k + 1).flatMap((x) => (x.speed === null ? [] : [x.speed])).sort((a, b) => a - b);
    out.set(r.id, speeds.length ? speeds[speeds.length >> 1] : null);
  });
  return out;
}

/** A run's own average moving speed (m/s): the usual speed of a run judged with no others. */
function ownSpeed(run: RunFile): number | null {
  const { t } = run.samples;
  const speed = metricSeries(run.samples, 'speed');
  let seconds = 0;
  for (let i = 0; i < t.length; i++) { const v = speed[i]; if (v !== null && v >= 0.5) seconds += sampleHold(t, i); }
  return seconds > 0 && run.distance > 0 ? run.distance / seconds : null;
}

/**
 * The run's effort of this length, if it has one: its fastest fragment that starts the way the
 * block starts (standing: right after a stop; flying: on the move), at least EFFORT_GAIN faster
 * than the usual speed (usualSpeeds; the run's own average when not given). The rest of the run
 * does not count: a time trial is one however fast the rest of it.
 */
export function effortIn(run: RunFile, kind: 'time' | 'distance', target: number, start: BlockStart = 'any', usual?: number | null): { from: number; to: number; gain: number } | null {
  const { t } = run.samples;
  const speed = metricSeries(run.samples, 'speed');
  const stops = stopTimes(t, speed);
  const allow = start === 'any' ? undefined : (time: number) => startKind(t, speed, time, stops) === start;
  const f = fastestFragment(run, kind, target, allow);
  if (!f) return null;
  const gain = effortGain(f.distance / (f.to - f.from), usual === undefined ? ownSpeed(run) : usual);
  return gain !== null && gain >= EFFORT_GAIN ? { from: f.from, to: f.to, gain } : null;
}

/** How much faster a speed is than the usual one (0.1 = 10 %); null without a usual speed. */
export function effortGain(speed: number, usual: number | null): number | null {
  return usual && usual > 0 && Number.isFinite(speed) ? speed / usual - 1 : null;
}

/** Standard lengths an effort is proposed for (model's choice). */
export const EFFORT_TARGETS: { kind: 'time' | 'distance'; target: number }[] = [
  { kind: 'distance', target: 3000 }, { kind: 'distance', target: 5000 }, { kind: 'distance', target: 10000 },
  { kind: 'time', target: 600 }, { kind: 'time', target: 1200 }, { kind: 'time', target: 1800 },
];


/**
 * The main effort of a tagged run: its longest lap of at least 2 minutes faster than the run's
 * average pace; in a run without one, the run after its first 150 s and before its last 60 s.
 */
export function mainEffort(run: RunFile): { from: number; to: number; lap: number | null } {
  const avg = run.distance > 0 ? run.duration / run.distance : 0;
  const hard = run.laps
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.duration >= 120 && l.distance > 0 && l.duration / l.distance < avg)
    .sort((a, b) => b.l.duration - a.l.duration)[0];
  if (hard && run.laps.length > 1) return { from: hard.l.start, to: hard.l.end, lap: hard.i + 1 };
  const end = run.samples.t[run.samples.t.length - 1] ?? 0;
  return { from: 150, to: Math.max(151, end - 60), lap: null };
}






/** The runs tagged with each workout type. */
export function workoutTypes(rows: IndexedRun[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const r of rows) if (r.workoutType) n.set(r.workoutType, (n.get(r.workoutType) ?? 0) + 1);
  return n;
}
