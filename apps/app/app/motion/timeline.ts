/** What the player and the charts work out from the rows, apart from any page. */
import { type ChartsData, JOINT_NAMES, type JointName, type Row } from '@isostride/core/motion';

/**
 * The last row that has begun at this time, or -1 before the first. Video times are rounded, hence the 5 ms, but less than
 * half of a frame, or of 240 in a second each would be taken for the next.
 */
export function rowAt(rows: Row[], time: number): number {
  let low = 0, high = rows.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const rounding = middle ? Math.min(0.005, (rows[middle].t - rows[middle - 1].t) * 0.4) : 0.005;
    if (rows[middle].t <= time + rounding) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/** Whether the film is in slow motion at a row, or anywhere up to another: its time is not that of the run there. */
export const slowAt = ({ rows, slow = [] }: ChartsData, from: number, to = from) =>
  slow.some(([a, b]) => rows[to].t > a - 0.001 && rows[from].t < b + 0.001);   // they are rounded to a millisecond

export interface Playhead {
  row: number;
  /** Says what is shown now. */
  set: (row: number) => void;
  /** Asks to show another row; the player, while there is one, takes the video there. */
  go: (row: number) => void;
  subscribe: (listener: () => void) => () => void;
}
/** The row that is shown, for the player and the charts, without drawing the whole page anew for each frame. */
export function createPlayhead(row = 0): Playhead {
  const listeners = new Set<() => void>();
  const head: Playhead = {
    row,
    set: row => { if (row !== head.row) { head.row = row; listeners.forEach(l => l()); } },
    go: row => head.set(row),
    subscribe: l => { listeners.add(l); return () => { listeners.delete(l); }; },
  };
  return head;
}

/** The next landing after a row, or the last one before it. */
export function landingFrom(data: ChartsData, row: number, direction: 1 | -1): number | null {
  const landings = (data.events ?? []).filter(e => !e.s.startsWith('T')).map(e => e.f).sort((a, b) => a - b);
  return (direction > 0 ? landings.find(f => f > row) : landings.findLast(f => f < row)) ?? null;
}

/** The first landing: before it the runner is often not in the picture yet. */
export const startOf = (data: ChartsData) => landingFrom(data, -1, 1) ?? Math.max(0, data.rows.findIndex(r => r.lhp || r.rhp));

export interface Contact { side: 'left' | 'right'; from: number; to: number }
/** From each landing to the toe-off of the same foot. The last may have no toe-off. */
export function contacts(data: ChartsData): Contact[] {
  const events = [...data.events ?? []].sort((a, b) => a.f - b.f);
  return events.flatMap((e, i): Contact[] => {
    if (e.s.startsWith('T')) return [];
    const later = events.slice(i + 1), off = later.find(o => o.s === `T${e.s}`), again = later.find(o => o.s === e.s);
    const to = off && (!again || off.f < again.f) ? off.f : e.f;
    return [{ side: e.s === 'L' ? 'left' : 'right', from: e.f, to }];
  });
}

/** A part of the picture with its proportions; all in shares of the picture. */
export interface Crop { x: number; y: number; size: number }
export const WHOLE: Crop = { x: 0, y: 0, size: 1 };
const MARGIN = 0.05, EDGE = 0.03, LEAST = 0.2;

/**
 * Keeps the runner in the middle and at one size. Smoothed to both sides, so that the
 * picture is the same whether a frame is played or jumped to.
 */
export function followRunner(rows: Row[], fps: number): Crop[] {
  let last = { x: 0.5, y: 0.5, size: 1, wide: 0, high: 0 };
  const boxes = rows.map(row => {
    const joints = JOINT_NAMES.flatMap(n => row[n] ? [row[n]] : []);
    if (joints.length >= 4) {
      const xs = joints.map(j => j[0]), ys = joints.map(j => j[1]);
      const [x0, x1, y1] = [Math.min(...xs), Math.max(...xs), Math.max(...ys)];
      const y0 = Math.min(...ys) - (y1 - Math.min(...ys)) * 0.1;   // the head reaches above the nose
      last = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) + 2 * MARGIN, wide: x1 - x0, high: y1 - y0 };
    }
    return last;
  });
  const xs = smooth(boxes.map(b => b.x), fps * 0.12), ys = smooth(boxes.map(b => b.y), fps * 0.4);
  const sizes = smooth(boxes.map(b => b.size), fps * 0.6);
  return boxes.map((box, i) => {
    const size = Math.min(1, Math.max(LEAST, sizes[i], box.wide + 2 * EDGE, box.high + 2 * EDGE));
    // However smooth, no joint may fall out of the picture
    const start = (middle: number, joints: number, length: number) => {
      const smoothed = middle - size / 2, first = joints - length / 2 - EDGE, last = joints + length / 2 + EDGE - size;
      return Math.min(Math.max(Math.min(Math.max(smoothed, last), first), 0), 1 - size);
    };
    return { x: start(xs[i], box.x, box.wide), y: start(ys[i], box.y, box.high), size };
  });
}

/** Mean of a window, twice, which leaves no corners. */
function smooth(values: number[], reach: number): number[] {
  const r = Math.max(1, Math.round(reach));
  const once = (v: number[]) => {
    const sums = [0];
    for (const x of v) sums.push(sums.at(-1)! + x);
    return v.map((_, i) => {
      // Near the ends the window gets smaller on both sides, so that it does not lean
      const k = Math.min(r, i, v.length - 1 - i);
      return (sums[i + k + 1] - sums[i - k]) / (2 * k + 1);
    });
  };
  return once(once(values));
}

export interface Spot { row: number; joint: JointName }
export interface Distance {
  cm: number;
  /** Along the run or the picture, up, and to the side or in depth. */
  parts: [along: number, up: number, aside: number | null];
  /** Along the way of the hips, for feet of two moments. */
  alongRun: boolean;
  in3d: boolean;
}
const FOOT = /^.(an|hl|ft)$/;

/** Between two joints, also of different moments. Null without the runner's height. */
export function distanceBetween(data: ChartsData, a: Spot, b: Spot): Distance | null {
  const from = data.rows[a.row][a.joint], to = data.rows[b.row][b.joint];
  if (!from || !to) return null;
  if (from.length === 6 && to.length === 6) {
    const [x, y, z] = [3, 4, 5].map(k => ((to[k] ?? 0) - (from[k] ?? 0)) * 100);
    const cm = Math.hypot(x, y, z);
    const way = a.row !== b.row && FOOT.test(a.joint) && FOOT.test(b.joint) ? wayOfHips(data.rows[a.row], data.rows[b.row]) : null;
    return way
      ? { cm, parts: [Math.abs(x * way[0] + z * way[1]), Math.abs(y), Math.abs(z * way[0] - x * way[1])], alongRun: true, in3d: true }
      : { cm, parts: [Math.abs(x), Math.abs(y), Math.abs(z)], alongRun: false, in3d: true };
  }
  if (!data.scaleX || !data.scaleY) return null;
  const zoom = ((data.rows[a.row].z ?? 1) + (data.rows[b.row].z ?? 1)) / 2;
  const x = Math.abs(to[0] - from[0]) * zoom * data.scaleX, y = Math.abs(to[1] - from[1]) * zoom * data.scaleY;
  return { cm: Math.hypot(x, y), parts: [x, y, null], alongRun: false, in3d: false };
}

function wayOfHips(a: Row, b: Row): [number, number] | null {
  const hips = (row: Row) => row.lhp?.length === 6 && row.rhp?.length === 6
    ? [(row.lhp[3] + row.rhp[3]) / 2, (row.lhp[5] + row.rhp[5]) / 2] : null;
  const from = hips(a), to = hips(b);
  if (!from || !to) return null;
  const x = to[0] - from[0], z = to[1] - from[1], length = Math.hypot(x, z);
  return length > 0.001 ? [x / length, z / length] : null;
}

/** Round values for an axis, about as many as wished. */
export function ticks(from: number, to: number, wished: number): number[] {
  const rough = (to - from) / Math.max(1, wished);
  if (!(rough > 0)) return [from];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map(k => k * power).find(s => s >= rough * 0.7)!;
  const out: number[] = [];
  for (let k = Math.ceil(from / step - 1e-9); k * step <= to + step * 1e-9; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}
