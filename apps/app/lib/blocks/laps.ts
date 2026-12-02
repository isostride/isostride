/**
 * The laps of a run one by one (the runner's "brakuje mozliwosci porownywania lapow w biegu", answered "ok zrob b": a kind of the
 * run chart with a bar a lap): which laps are the work and which the rest between, and how a metric moved over the work laps.
 */

/** Laps whose speeds differ less than this, fastest over slowest, are all of one effort: every one of them work. */
const EVEN_LAPS = 1.15;
/** A lap shorter than this, s or m, is a stub (the lap button pressed again as the watch stops): never work, never told apart by. */
const STUB_SECONDS = 30;
const STUB_METRES = 100;

/**
 * Which laps are work: those of the faster group, split where the speeds sorted leave their largest gap (the jogs between reps,
 * the warm-up and the cool-down the slower group); every lap with fewer than 3, or with speeds that hardly differ. A stub of a lap
 * (under 30 s or 100 m) is left out of the split and is no work: its pace, of a few seconds, moved the split (a 12 s lap at 6:31
 * made a 5:28 warm-up a work lap).
 */
export function workLaps(laps: { distance: number; duration: number }[]): boolean[] {
  const speeds = laps.map((l) => (l.duration >= STUB_SECONDS && l.distance >= STUB_METRES ? l.distance / l.duration : 0));
  const moving = speeds.filter((v) => v > 0).sort((a, b) => a - b);
  if (moving.length < 3 || moving[moving.length - 1] / moving[0] < EVEN_LAPS) return speeds.map((v) => v > 0);
  let cut = moving[moving.length - 1];
  let gap = 0;
  for (let i = 1; i < moving.length; i++) {
    const g = moving[i] / moving[i - 1];
    if (g > gap) { gap = g; cut = moving[i]; }
  }
  return speeds.map((v) => v >= cut);
}

/** How a metric moved over the work laps: the least-squares line's value at the first and the last, and the change, %. */
export interface LapTrend {
  first: number;
  last: number;
  /** (last − first) / first × 100 */
  change: number;
}

/** The trend of the values of the work laps by their order among them; null with fewer than 3 work laps of a value. */
export function lapTrend(values: (number | null)[], work: boolean[]): LapTrend | null {
  const pts = values.flatMap((v, i) => (work[i] && v !== null && Number.isFinite(v) ? [{ x: i, y: v }] : []));
  if (pts.length < 3) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  let sxy = 0;
  let sxx = 0;
  for (const p of pts) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; }
  const slope = sxx ? sxy / sxx : 0;
  const at = (x: number) => my + slope * (x - mx);
  const first = at(pts[0].x);
  const last = at(pts[pts.length - 1].x);
  return { first, last, change: first ? ((last - first) / first) * 100 : 0 };
}
