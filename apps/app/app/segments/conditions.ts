import { boundsOn, isBounded, withMeasure, type Bounds, type Conditions, type Stat } from '@isostride/core/blocks';

/**
 * The segment's conditions as the editor shows them (requirement "Segment conditions on any metric"): a row each, keyed
 * "<metric>|avg" (on the measure's value: its average, or the statistic chosen for it), "<metric>|every" (in every 10 s
 * window), "distance" and "duration" (its totals), "inRunTime" and "inRunDistance" (where it lies in the run). The rule keeps
 * a range a measure and a check (core/blocks Conditions.measures).
 */
export type { Bounds };

export const NO_BOUNDS: Bounds = { min: null, max: null };
export const isBound = (b: Bounds) => isBounded(b);

/** The rows of the position in the run (s, m from its start), kept as bounds of their own. */
const PLACE = ['inRunTime', 'inRunDistance'] as const;
type Place = (typeof PLACE)[number];
const isPlace = (key: string): key is Place => (PLACE as readonly string[]).includes(key);
// i18n-ignore: the keys of the rows, not texts
const isTotal = (key: string) => key === 'distance' || key === 'duration';
const split = (key: string) => { const [metric, way] = key.split('|'); return { metric, every: way === 'every' }; };
// i18n-ignore: the checks' keys, not texts
const STAT_CHECKS: readonly Stat[] = ['avg', 'median', 'min', 'max'];

/** A row's bounds in the conditions, with the statistic they are checked on; none when it is not set. */
export function filterOf(c: Conditions, key: string): Bounds & { stat: Stat } {
  if (isPlace(key)) return { ...(c[key] ?? NO_BOUNDS), stat: 'avg' };
  if (isTotal(key)) return { ...boundsOn(c, key, 'total'), stat: 'avg' };
  const { metric, every } = split(key);
  if (every) return { ...boundsOn(c, metric, 'every'), stat: 'avg' };
  const m = c.measures.find((x) => x.metric === metric && (STAT_CHECKS as readonly string[]).includes(x.on));
  return m ? { min: m.min, max: m.max, stat: m.on as Stat } : { ...NO_BOUNDS, stat: 'avg' };
}

/** A row's bounds in the conditions; none when it is not set. */
export const boundsOf = (c: Conditions, key: string): Bounds => { const { min, max } = filterOf(c, key); return { min, max }; };

/** The conditions with a row's bounds set (checked on a statistic: the average when left out), or the row taken away with no bounds. */
export function withBounds(c: Conditions, key: string, b: Bounds, stat: Stat = 'avg'): Conditions {
  if (isPlace(key)) { const { [key]: _old, ...rest } = c; return isBounded(b) ? { ...rest, [key]: { min: b.min, max: b.max } } : rest; }
  if (isTotal(key)) return withMeasure(c, key, 'total', b);
  const { metric, every } = split(key);
  if (every) return withMeasure(c, metric, 'every', b);
  // One range on the measure's value: the statistic it was checked on gives way to the one chosen.
  const was = c.measures.find((x) => x.metric === metric && (STAT_CHECKS as readonly string[]).includes(x.on));
  const cleared = was && was.on !== stat ? { ...c, measures: c.measures.filter((x) => x !== was) } : c;
  return withMeasure(cleared, metric, stat, b);
}
