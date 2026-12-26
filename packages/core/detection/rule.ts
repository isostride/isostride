import { DEFAULT_TOLERANCES, bestProfileMatch, boundsOn, isBounded, followsLayout, repLaps, lapKey, meets, stretches, trackOf, type Conditions, type Rule, type Tolerances } from '@isostride/core/blocks';
import { aggregatesHold, averaged, efficiencyAt, everyWindow, hasAlways, lapSubject, matchesRunFilter, meetsConditions, runSubject, stretchSubject, windowValue } from './match';
import { resample, type TrackPoint } from '@isostride/core/geo';
import { isPace, metricSeries, secondsPerKm, type IndexedRun, type RunFile } from '@isostride/core/kernel';
import { startKind, stopTimes } from './instance';
import { effortIn, mainEffort } from './logical';
import { findPasses } from './routeMatch';

/**
 * The segments a rule selects in one run (the author's remodelling: the system picks every
 * segment by itself and uses it): whole runs, laps, the fastest stretches of a
 * length, or stretches that keep the conditions for a time; each must meet the conditions on
 * average and in every 10 s window, and start the way the rule says.
 */

export interface Segment {
  from: number;
  to: number;
  /** the lap it is, 1-based, for a lap rule */
  lap?: number;
  /** the route's bearing, for a pass over a route */
  heading?: number;
}

const WINDOW = 10;
/** At most this many stretches of a length from one run (model's choice: an interval session has fewer). */
export const MAX_STRETCHES = 30;

/**
 * A count, up to each 10 s window, of the windows that break an "always" condition: heart rate
 * outside its bounds (or not recorded), or, while moving, pace outside its band or a metric of
 * the measures outside its range (or not recorded).
 */
function brokenBefore(run: RunFile, c: Conditions): Int32Array {
  const w = run.windows;
  const acc = new Int32Array(w.start.length + 1);
  const every = everyWindow(c);
  for (let k = 0; k < w.start.length; k++) {
    // The heart rate in every window, the others while moving; a window without the value breaks it.
    const bad = every.some((m) => {
      if (m.metric !== 'heartRate' && w.flags.stopped[k]) return false;
      const v = m.metric === 'heartRate' ? (w.values.heartRate?.[k] ?? null) : windowValue(run, m.metric, k);
      return v === null || (m.min !== null && v < m.min) || (m.max !== null && v > m.max);
    });
    acc[k + 1] = acc[k] + (bad ? 1 : 0);
  }
  return acc;
}

/** True when no window whose centre lies in [from, to) breaks an "always" condition. */
function holds(acc: Int32Array, from: number, to: number): boolean {
  const n = acc.length - 1;
  const k0 = Math.min(n, Math.max(0, Math.ceil((from - WINDOW / 2) / WINDOW)));
  const k1 = Math.min(n, Math.max(k0, Math.ceil((to - WINDOW / 2) / WINDOW)));
  return acc[k1] - acc[k0] === 0;
}

/** The distance a run had covered at a time (s): its last sample's at or before it; 0 before the first. */
function distanceAt(run: RunFile, at: number): number {
  const { t, distance } = run.samples;
  let lo = 0;
  let hi = t.length - 1;
  let d = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (t[mid] <= at) { lo = mid + 1; } else hi = mid - 1; }
  for (let k = hi; k >= 0; k--) if (distance[k] !== null) { d = distance[k]!; break; }
  return d;
}

/** The time (s) a run reached a distance (m); null when it never did. */
function timeAt(run: RunFile, d: number): number | null {
  const { t, distance } = run.samples;
  for (let k = 0; k < t.length; k++) if ((distance[k] ?? -1) >= d) return t[k];
  return null;
}

/**
 * True when a stretch [from, to) s lies where the conditions place it in the run (the dimension of the position in the run):
 * within their times, and their distances, from its start.
 */
function placed(run: RunFile, c: Conditions, from: number, to: number): boolean {
  const tb = c.inRunTime;
  if (tb && ((tb.min !== null && from < tb.min) || (tb.max !== null && to > tb.max))) return false;
  const db = c.inRunDistance;
  if (db && (db.min !== null || db.max !== null)) {
    if (db.min !== null && distanceAt(run, from) < db.min) return false;
    if (db.max !== null && distanceAt(run, to) > db.max) return false;
  }
  return true;
}

/** The fastest stretches of a length that meet the conditions: the best, or every one that does not overlap a faster one. */
function fastest(rule: Rule, run: RunFile, acc: Int32Array | null, startsRight: (t: number) => boolean): Segment[] {
  if (rule.shape.type !== 'fastest') return [];
  const c = rule.conditions;
  const { idx, list } = stretches(run, rule.shape.kind, rule.shape.target);
  // Heart rate summed up to each sample with a distance, for the mean of any stretch.
  const hr = metricSeries(run.samples, 'heartRate');
  const sum = new Float64Array(idx.length + 1);
  const cnt = new Int32Array(idx.length + 1);
  for (let k = 0; k < idx.length; k++) { const h = hr[idx[k]]; sum[k + 1] = sum[k] + (h ?? 0); cnt[k + 1] = cnt[k] + (h === null ? 0 : 1); }
  const hrBand = boundsOn(c, 'heartRate', 'avg');
  const paceBand = boundsOn(c, 'speed', 'avg');
  const hrSet = isBounded(hrBand);
  const effBand = boundsOn(c, 'efficiency', 'avg');
  const effSet = isBounded(effBand);
  // The metrics the conditions ask on average, summed the same way, as a stretch's is read (the samples in motion):
  // they were not looked at here, and "Fastest 5 min · Power 300–350 W" gave the fastest 5 minutes whatever their power.
  const speed = metricSeries(run.samples, 'speed');
  const sums = new Map(averaged(c).map((m) => {
    const series = metricSeries(run.samples, m);
    const msum = new Float64Array(idx.length + 1);
    const mcnt = new Int32Array(idx.length + 1);
    for (let k = 0; k < idx.length; k++) { const v = series[idx[k]]; const on = v !== null && (speed[idx[k]] ?? 1) >= 0.5; msum[k + 1] = msum[k] + (on ? v : 0); mcnt[k + 1] = mcnt[k] + (on ? 1 : 0); }
    return [m, { msum, mcnt }];
  }));
  const ranges = c.measures.filter((m) => m.on === 'avg' && sums.has(m.metric) && (m.min !== null || m.max !== null));
  const ok = list.filter((s) => {
    const pace = (s.to - s.from) / (s.distance / 1000);
    if ((paceBand.min !== null && pace < paceBand.min) || (paceBand.max !== null && pace > paceBand.max)) return false;
    for (const { metric, min: lo, max: hi } of ranges) {
      const { msum, mcnt } = sums.get(metric)!;
      const n = mcnt[s.j] - mcnt[s.i];
      const mean = n ? (msum[s.j] - msum[s.i]) / n : null;
      const value = mean !== null && isPace(metric) ? secondsPerKm(mean) : mean;
      if (value === null || (lo !== null && value < lo) || (hi !== null && value > hi)) return false;
    }
    if (hrSet || effSet) {
      const n = cnt[s.j] - cnt[s.i];
      const mean = n ? (sum[s.j] - sum[s.i]) / n : null;
      if (hrSet && !meets(mean, hrBand)) return false;
      if (effSet && !meets(efficiencyAt(pace, mean), effBand)) return false;
    }
    return (!acc || holds(acc, s.from, s.to)) && startsRight(s.from) && placed(run, c, s.from, s.to) && aggregatesHold(run, c, s.from, s.to);
  });
  ok.sort((a, b) => b.distance / (b.to - b.from) - a.distance / (a.to - a.from));
  if (rule.pick === 'best') return ok.slice(0, 1).map((s) => ({ from: s.from, to: s.to }));
  const taken: Segment[] = [];
  for (const s of ok) {
    if (taken.length >= MAX_STRETCHES) break;
    if (!taken.some((x) => s.from < x.to && x.from < s.to)) taken.push({ from: s.from, to: s.to });
  }
  return taken.sort((a, b) => a.from - b.from);
}

/** The stretches of unbroken running, at least minDuration long, in which no window breaks an "always" condition. */
function steady(rule: Rule, run: RunFile, acc: Int32Array | null): Segment[] {
  if (rule.shape.type !== 'steady') return [];
  const w = run.windows;
  const out: Segment[] = [];
  let k0 = -1;
  for (let k = 0; k <= w.start.length; k++) {
    const good = k < w.start.length && !w.flags.stopped[k] && (w.values.speed?.[k] ?? null) !== null && (!acc || acc[k + 1] - acc[k] === 0);
    if (good) { if (k0 < 0) k0 = k; continue; }
    if (k0 >= 0) {
      const from = w.start[k0];
      const to = w.start[k - 1] + WINDOW;
      if (to - from >= rule.shape.minDuration) out.push({ from, to });
      k0 = -1;
    }
  }
  return out;
}

/** The segments of one run a rule selects: none when the run is not one the rule draws from. */
export function ruleSegments(rule: Rule, run: RunFile, row: IndexedRun, ctx: { track?: TrackPoint[]; tolerances?: Tolerances; /** the runner's usual speed at the run, m/s (usualSpeeds), for an effort */ usual?: number | null } = {}): Segment[] {
  if (!matchesRunFilter(rule.runs, row)) return [];
  // Runs of a layout of laps, identical or similar (requirement "Segments by lap layout").
  const layout = rule.runs.layout;
  if (layout && !followsLayout(run, layout.laps, layout.match)) return [];
  const c = rule.conditions;
  const acc = hasAlways(c) ? brokenBefore(run, c) : null;
  const avg = averaged(c);
  const speed = metricSeries(run.samples, 'speed');
  const stops = c.start === 'any' ? [] : stopTimes(run.samples.t, speed);
  const startsRight = (t: number) => c.start === 'any' || startKind(run.samples.t, speed, t, stops) === c.start;
  const end = (run.samples.t[run.samples.t.length - 1] ?? 0) + 1;

  const shape = rule.shape;
  if (shape.type === 'fastest' && !shape.effort) return fastest(rule, run, acc, startsRight);
  const tol = ctx.tolerances ?? DEFAULT_TOLERANCES;
  // The stretches a reference finds, then the conditions on each.
  let candidates: Segment[] | null = null;
  if (shape.type === 'fastest') {
    // Run as an effort: the run's fastest stretch of the length, when it is one (against the usual pace).
    const e = effortIn(run, shape.kind, shape.target, c.start, ctx.usual);
    candidates = e ? [{ from: e.from, to: e.to }] : [];
  } else if (shape.type === 'span') {
    // A part of the run by its position: from a time or a distance to another (or the end); none when the run stops short of it.
    const a = shape.kind === 'time' ? (shape.from < end ? shape.from : null) : timeAt(run, shape.from);
    const b = shape.to === null ? end : shape.kind === 'time' ? (shape.to <= end ? shape.to : null) : timeAt(run, shape.to);
    candidates = a !== null && b !== null && b > a ? [{ from: a, to: b }] : [];
  } else if (shape.type === 'main') {
    const m = mainEffort(run);
    candidates = [{ from: m.from, to: m.to, ...(m.lap === null ? {} : { lap: m.lap }) }];
  } else if (shape.type === 'pattern') {
    // The reps of the layout: its effort laps in a run of the same laps, a run's own in one of the same reps.
    candidates = followsLayout(run, shape.laps, shape.match, shape.tolerance) ? repLaps(run, shape.laps, shape.match).map((i) => ({ from: run.laps[i].start, to: run.laps[i].end, lap: i + 1 })) : [];
  } else if (shape.type === 'route') {
    // A run without GPS has no passes.
    const pts = ctx.track ?? resample(run.samples.lat, run.samples.lon, run.samples.t, 10);
    candidates = findPasses(shape.track, pts, tol.routeRadius, tol.routeShare).map((p) => ({ from: pts[p.from].t, to: pts[p.to].t, heading: shape.heading }));
  } else if (shape.type === 'profile') {
    // The best stretch among those in the rule's pace band, so a faster or slower one does not hide it.
    const m = bestProfileMatch(shape.key, trackOf(run), shape.minScore, [], boundsOn(c, 'speed', 'avg'));
    candidates = m ? [{ from: m.from, to: m.to }] : [];
  }
  if (candidates) {
    // The start too (standing, flying), as for laps and steady stretches: it was asked of those alone, and "Reps of
    // 6 × 1 km · standing start" kept every rep. An effort's start is already asked of its search above.
    const startOk = (seg: Segment) => (shape.type === 'fastest' ? true : startsRight(seg.from));
    const kept = candidates.filter((seg) => meetsConditions(c, seg.lap ? lapSubject(run, seg.lap - 1, avg) : stretchSubject(run, seg.from, seg.to, avg)) && (!acc || holds(acc, seg.from, seg.to)) && startOk(seg) && placed(run, c, seg.from, seg.to) && aggregatesHold(run, c, seg.from, seg.to));
    return rule.pick === 'best' && kept.length > 1 ? [kept.reduce((a, b) => ((stretchSubject(run, b.from, b.to).pace ?? Infinity) < (stretchSubject(run, a.from, a.to).pace ?? Infinity) ? b : a))] : kept;
  }

  let found: { seg: Segment; pace: number | null }[] = [];
  if (rule.shape.type === 'run') {
    const s = avg.length ? { ...runSubject(row), means: stretchSubject(run, 0, end, avg).means } : runSubject(row);
    if (meetsConditions(c, s) && (!acc || holds(acc, 0, end)) && aggregatesHold(run, c, 0, end)) found = [{ seg: { from: 0, to: end }, pace: s.pace }];
  } else if (rule.shape.type === 'lap') {
    const planned = rule.shape.planned;
    run.laps.forEach((lap, i) => {
      // Only the laps the runner set up as this length: auto-laps and presses are no workout.
      if (planned) {
        const k = lapKey(lap, i, run.laps);
        const value = planned.kind === 'time' ? lap.duration : lap.distance;
        if (!k || k.kind !== planned.kind || Math.abs(value - planned.target) > planned.target * planned.tolerance) return;
      }
      const s = lapSubject(run, i, avg);
      if (meetsConditions(c, s) && (!acc || holds(acc, lap.start, lap.end)) && startsRight(lap.start) && placed(run, c, lap.start, lap.end) && aggregatesHold(run, c, lap.start, lap.end)) found.push({ seg: { from: lap.start, to: lap.end, lap: i + 1 }, pace: s.pace });
    });
  } else {
    for (const seg of steady(rule, run, acc)) {
      const s = stretchSubject(run, seg.from, seg.to, avg);
      if (meetsConditions(c, s) && startsRight(seg.from) && placed(run, c, seg.from, seg.to) && aggregatesHold(run, c, seg.from, seg.to)) found.push({ seg, pace: s.pace });
    }
  }
  // The best of a run: its fastest qualifying segment.
  if (rule.pick === 'best' && found.length > 1) found = [found.reduce((a, b) => ((b.pace ?? Infinity) < (a.pace ?? Infinity) ? b : a))];
  return found.map((f) => f.seg);
}
