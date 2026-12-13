/**
 * The scales and the bins of the charts, apart from their drawing: an agent that reads a comparison through the MCP server is told
 * the bins the screen draws (requirement "Agent works on the data folder").
 */

/** Round tick values covering [lo, hi]: steps of 1, 2, 2.5 or 5 × 10ⁿ, about `count` of them. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  if (hi === lo) { hi = lo + 1; lo = lo - 1; }
  const raw = (hi - lo) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  // `|| 0`: a first tick of −0 (a low just under zero) is 0.
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.round(v / step) * step || 0);
  return out;
}

/**
 * Widens [lo, hi] around its middle to at least `minSpan`, so that a difference too small to
 * matter (1.46 against 1.47 m per beat) does not fill the whole chart.
 */
export function ensureSpan(lo: number, hi: number, minSpan = 0): [number, number] {
  if (hi - lo >= minSpan) return [lo, hi];
  const mid = (lo + hi) / 2;
  return [mid - minSpan / 2, mid + minSpan / 2];
}

/** The range of the values between the q and 1 − q quantiles, padded a little: one spike does not flatten the rest. */
export function robustExtent(values: number[], q = 0.02, pad = 0.1): [number, number] {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return [0, 1];
  const lo = s[Math.floor((s.length - 1) * q)];
  const hi = s[Math.ceil((s.length - 1) * (1 - q))];
  const p = (hi - lo) * pad || Math.abs(hi) * 0.05 || 1;
  return [lo - p, hi + p];
}

/**
 * The rolling mean of a series over `seconds` centred on each value (the noise taken out: a spline
 * only joins points, a mean removes the noise); a missing value (a stop) stays
 * missing, so the line still breaks there, and the values on either side are left out of means.
 */
export function rollingMean(x: number[], y: (number | null)[], seconds: number): (number | null)[] {
  if (seconds <= 1 || !x.length) return y;
  const half = seconds / 2;
  const out: (number | null)[] = new Array(y.length).fill(null);
  let a = 0;
  let b = 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < x.length; i++) {
    // The window [x - half, x + half]: values enter at b and leave at a.
    while (b < x.length && x[b] <= x[i] + half) { if (y[b] !== null) { sum += y[b]!; n++; } b++; }
    while (x[a] < x[i] - half) { if (y[a] !== null) { sum -= y[a]!; n--; } a++; }
    out[i] = y[i] === null || !n ? null : sum / n;
  }
  return out;
}

/** Round ticks of an axis: of its own steps (a pace's whole seconds), the least of them giving at most `count`; else 1, 2, 2.5, 5 × 10ⁿ. */
export function stepTicks(lo: number, hi: number, steps: number[] | undefined, count = 4): number[] {
  if (!steps?.length) return niceTicks(lo, hi, count);
  const step = steps.find((s) => (hi - lo) / s <= count) ?? steps[steps.length - 1];
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

/** Equal bins: where they start and end, and how many. */
export interface Bins { lo: number; hi: number; n: number }

/** Bins of a width of their own on its multiples (so on the zones' boundaries), wider past `most` of them. */
function binsOfWidth(lo: number, hi: number, width: number, most: number): Bins {
  let w = width;
  while ((hi - lo) / w > most) w *= 2;
  const a = Math.floor(lo / w) * w;
  const b = Math.max(a + w, Math.ceil(hi / w) * w);
  return { lo: a, hi: b, n: Math.round((b - a) / w) };
}

/** The most bins a histogram of the metric's own width has, and the most cells of an axis of a heatmap. */
const MAX_BINS = 400;
const MAX_CELLS = 40;

/** The bins of a histogram of the values: as many as asked; else of the metric's own width, else by the number of values. */
export function histogramBins(values: number[], { minSpan, binWidth, bins }: { minSpan: number; binWidth?: number; bins?: number }): Bins {
  const [lo, hi] = ensureSpan(...robustExtent(values, 0.01, 0.05), minSpan);
  if (!bins && binWidth && binWidth > 0) return binsOfWidth(lo, hi, binWidth, MAX_BINS);
  return { lo, hi, n: bins ?? Math.max(6, Math.min(24, Math.round(Math.sqrt(values.length) * 2))) };
}

/** The cells of an axis of a heatmap: as many as asked; else of the metric's own width, else 16. */
export function heatCells(values: number[], { minSpan, binWidth, bins }: { minSpan: number; binWidth?: number; bins?: number }): Bins {
  const [lo, hi] = ensureSpan(...robustExtent(values, 0.01, 0.04), minSpan);
  if (!bins && binWidth && binWidth > 0) return binsOfWidth(lo, hi, binWidth, MAX_CELLS);
  return { lo, hi, n: bins ?? 16 };
}

/** The bin a value falls in; those past the ends in the first and the last. */
export const binOf = (b: Bins, v: number): number => Math.min(b.n - 1, Math.max(0, Math.floor((v - b.lo) / ((b.hi - b.lo) / b.n))));

/** How many of the values fall in each bin. */
export function countIn(b: Bins, values: number[]): number[] {
  const c: number[] = new Array(b.n).fill(0);
  for (const v of values) if (Number.isFinite(v)) c[binOf(b, v)]++;
  return c;
}

/** Pearson's correlation of the points; null when either does not vary. */
export function correlation(points: { x: number; y: number }[]): number | null {
  const n = points.length;
  if (!n) return null;
  const [mX, mY] = [points.reduce((a, p) => a + p.x, 0) / n, points.reduce((a, p) => a + p.y, 0) / n];
  let sxy = 0; let sxx = 0; let syy = 0;
  for (const p of points) { sxy += (p.x - mX) * (p.y - mY); sxx += (p.x - mX) ** 2; syy += (p.y - mY) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

/** A bin of a relation: its range of x, the mean of y in it with its standard deviation, and its points. */
export interface RelationBin { a: number; b: number; mean: number; sd: number; n: number }

/**
 * One metric against another: x cut into round bins, the same for every group (about 16, fewer with few points), each group's mean
 * of y in each with its standard deviation, a bin of fewer than `minPerBin` points left out; the ranges of both axes and the
 * correlation of all the points. Null under two points.
 */
export function relationOf(groups: { x: number; y: number }[][], x: { minSpan: number; steps?: number[] }, y: { minSpan: number }, minPerBin: number): { x: [number, number]; y: [number, number]; start: number; step: number; bins: RelationBin[][]; r: number | null } | null {
  const all = groups.flat();
  if (all.length < 2) return null;
  const [x0, x1] = ensureSpan(...robustExtent(all.map((p) => p.x), 0.01, 0.04), x.minSpan);
  const ys = ensureSpan(...robustExtent(all.map((p) => p.y), 0.01, 0.06), y.minSpan);
  const ticks = stepTicks(x0, x1, x.steps, Math.max(4, Math.min(16, Math.round(all.length / (2 * minPerBin)))));
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : (x1 - x0) / 8;
  const start = Math.floor(x0 / step) * step;
  const binsOf = (points: { x: number; y: number }[]): RelationBin[] => {
    const by = new Map<number, number[]>();
    for (const p of points) { const k = Math.floor((p.x - start) / step); by.set(k, [...(by.get(k) ?? []), p.y]); }
    return [...by.entries()].filter(([, v]) => v.length >= minPerBin).sort((a, b) => a[0] - b[0]).map(([k, v]) => {
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1));
      const a = start + k * step;
      return { a, b: a + step, mean, sd, n: v.length };
    });
  };
  return { x: [x0, x1], y: ys, start, step, bins: groups.map(binsOf), r: correlation(all) };
}
