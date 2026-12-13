import type { TrackPoint } from '@isostride/core/geo';
import { isPace, type IndexedRun, type RunFile } from '@isostride/core/kernel';
import { buildInstance } from './instance';
import { blockMetricsOf, asRule, type BlockDefinition, type BlockInstance, type Stat } from '@isostride/core/blocks';
import { windowStat } from './match';
import { ruleSegments } from './rule';

/** Detects the instances of one block definition in one run (spec F10); `usual`, the runner's usual speed at it (usualSpeeds), for an effort. */
export function detectInstances(def: BlockDefinition, run: RunFile, row: IndexedRun, track: TrackPoint[], usual?: number | null): BlockInstance[] {
  // One model: every block is a rule (an older kind read as one); its segments, each read by its statistic.
  const rule = asRule(def.params, def.tolerances);
  const segs = ruleSegments(rule, run, row, { track: rule.shape.type === 'route' ? track : undefined, tolerances: def.tolerances, usual });
  return segs.map((s) => withStat(buildInstance(def, run, row, s.from, s.to, { lap: s.lap ?? null, ...(s.heading === undefined ? {} : { heading: s.heading }) }), run, rule.stat, rule.stats));
}

/**
 * An instance read by a statistic other than the average: each metric from the 10 s windows with
 * movement inside it (the median, the minimum or the maximum); pace statistics are of the pace,
 * so the minimum is the fastest window.
 */
function withStat(i: BlockInstance, run: RunFile, stat: Stat, stats: Record<string, Stat> = {}): BlockInstance {
  if (stat === 'avg' && Object.values(stats).every((s) => s === 'avg')) return i;
  const metrics = { ...i.metrics };
  for (const m of blockMetricsOf(run.metrics.map((x) => x.key))) {
    // Each measure by its own aggregation, the others by the rule's.
    const st = stats[m] ?? stat;
    if (st === 'avg') continue;
    const v = windowStat(run, m, st, i.start, i.end);
    metrics[m] = v === null ? null : isPace(m) ? Math.round((1000 / v) * 1000) / 1000 : Math.round(v * 10000) / 10000;
  }
  return { ...i, metrics };
}

