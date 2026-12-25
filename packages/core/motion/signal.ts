/** Signal functions that give the same numbers as those of NumPy and SciPy. */

/** The sum, more exact than adding: carries along what each addition rounds off. */
export function sum(v: number[]): number {
  let total = 0, lost = 0;
  for (const x of v) {
    const next = total + x;
    lost += Math.abs(total) >= Math.abs(x) ? total - next + x : x - next + total;
    total = next;
  }
  return total + lost;
}

export const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/** Population standard deviation, as np.std. */
export function std(v: number[]): number {
  const m = mean(v);
  return Math.sqrt(mean(v.map(x => (x - m) ** 2)));
}

export function percentile(v: number[], q: number): number {
  if (v.some(Number.isNaN)) return NaN;
  const sorted = v.toSorted((a, b) => a - b);
  const at = q / 100 * (sorted.length - 1);
  const low = Math.floor(at), t = at - low;
  const a = sorted[low], b = sorted[Math.min(low + 1, sorted.length - 1)];
  return t >= 0.5 ? b - (b - a) * (1 - t) : a + (b - a) * t;
}

export const median = (v: number[]) => percentile(v, 50);

/**
 * Fixed decimals: a value exactly half way goes to the even
 * neighbour, where toFixed goes away from zero, and a negative zero keeps its sign.
 */
export function fixed(x: number, digits: number): string {
  if (Object.is(x, -0)) return `-${(0).toFixed(digits)}`;
  const halves = Math.abs(x) * 2 ** (digits + 1);
  if (!Number.isInteger(halves) || halves % 2 === 0) return x.toFixed(digits);
  const below = Math.floor(Math.abs(x) * 10 ** digits);
  const even = below % 2 === 0 ? below : below + 1;
  return `${x < 0 ? '-' : ''}${(even / 10 ** digits).toFixed(digits)}`;
}

/** To the nearest, as `fixed` does. */
export const round = (x: number, digits = 0) => Number.isFinite(x) ? Number(fixed(x, digits)) : x;

/** Fills the gaps (null) on a straight line between their neighbours, the ends with the nearest value. */
export function fillGaps(series: (number | null)[]): number[] {
  const known = series.flatMap((v, i) => v === null || Number.isNaN(v) ? [] : [i]);
  if (known.length === 0) return series.map(() => NaN);
  let k = 0;
  return series.map((v, i) => {
    if (v !== null && !Number.isNaN(v)) return v;
    while (k + 1 < known.length && known[k + 1] < i) k++;
    const a = known[k], b = known[k + 1];
    if (i < a || b === undefined) return series[a]!;
    const va = series[a]!, vb = series[b]!;
    return (vb - va) / (b - a) * (i - a) + va;
  });
}

/** At 0, the parabola that fits the values best, by their weights; a line or the mean where there are too few of them. */
export function parabolaAt(x: number[], y: number[], weights = x.map(() => 1)): number {
  const basis: number[][] = [];
  let value = 0;
  for (let degree = 0; degree <= Math.min(2, x.length - 1); degree++) {
    // Orthogonal over the places, as for cubicFit; the last entry is the polynomial at 0
    let v = [...x, 0].map(p => p ** degree);
    const dot = (a: number[], b: number[]) => { let s = 0; for (let i = 0; i < x.length; i++) s += weights[i] * a[i] * b[i]; return s; };
    for (let pass = 0; pass < 2; pass++) for (const b of basis) { const d = dot(v, b); v = v.map((p, i) => p - d * b[i]); }
    const length = Math.sqrt(dot(v, v));
    if (length < 1e-6) break;
    v = v.map(p => p / length);
    basis.push(v);
    value += dot(v, y) * v[x.length];
  }
  return value;
}

/**
 * Savitzky-Golay: each value becomes that of the cubic that fits its window best.
 * The first and last half window are read off the cubic of the outermost window.
 */
export function savgol(values: number[], window: number): number[] {
  const half = (window - 1) / 2;
  const fit = cubicFit(half);
  const at = (from: number, row: number) => {
    let sum = 0;
    for (let j = 0; j < window; j++) sum += fit[row][j] * values[from + j];
    return sum;
  };
  const last = values.length - window;
  return values.map((_, i) => {
    const from = Math.min(Math.max(i - half, 0), last);
    return at(from, i - from);
  });
}

/** Row r: the weights that give the best cubic's value at place r of the window. */
function cubicFit(half: number): number[][] {
  // Orthogonal polynomials over -half..half (Gram-Schmidt), so nothing has to be inverted
  const places = Array.from({ length: 2 * half + 1 }, (_, i) => (i - half) / half);
  const basis: number[][] = [];
  for (let degree = 0; degree <= 3; degree++) {
    let v = places.map(p => p ** degree);
    for (let pass = 0; pass < 2; pass++) for (const b of basis) {
      const dot = v.reduce((s, x, i) => s + x * b[i], 0);
      v = v.map((x, i) => x - dot * b[i]);
    }
    const norm = Math.hypot(...v);
    basis.push(v.map(x => x / norm));
  }
  return places.map((_, r) => places.map((_, c) => basis.reduce((s, b) => s + b[r] * b[c], 0)));
}

export interface PeakOptions {
  prominence: number;
  height: number;
  distance: number;     // least time between two peaks
  times?: number[];     // of the values; their places when not given
}

/** scipy.signal.find_peaks: places of the local maxima; of a flat top, its middle. */
export function findPeaks(x: number[], { prominence, height, distance, times = x.map((_, i) => i) }: PeakOptions): number[] {
  let peaks: number[] = [];
  for (let i = 1; i < x.length - 1; i++) {
    if (!(x[i - 1] < x[i])) continue;
    let end = i;
    while (end < x.length - 2 && x[end + 1] === x[i]) end++;
    if (x[end + 1] < x[i]) { peaks.push(Math.floor((i + end) / 2)); i = end; }
  }
  peaks = peaks.filter(p => x[p] >= height);

  // Too close to a higher one: out
  const keep = peaks.map(() => true);
  const byHeight = peaks.map((_, i) => i).sort((a, b) => x[peaks[a]] - x[peaks[b]] || a - b);
  for (const i of byHeight.reverse()) {
    if (!keep[i]) continue;
    for (let k = i - 1; k >= 0 && times[peaks[i]] - times[peaks[k]] < distance; k--) keep[k] = false;
    for (let k = i + 1; k < peaks.length && times[peaks[k]] - times[peaks[i]] < distance; k++) keep[k] = false;
  }
  return peaks.filter((p, i) => keep[i] && prominenceOf(x, p).prominence >= prominence);
}

export interface Prominence { prominence: number; leftBase: number; rightBase: number }

/** How far a peak stands out: down to the higher of the lowest points before a higher peak. */
export function prominenceOf(x: number[], peak: number): Prominence {
  let leftBase = peak, rightBase = peak;
  for (let i = peak; i >= 0 && x[i] <= x[peak]; i--) if (x[i] < x[leftBase]) leftBase = i;
  for (let i = peak; i < x.length && x[i] <= x[peak]; i++) if (x[i] < x[rightBase]) rightBase = i;
  return { prominence: x[peak] - Math.max(x[leftBase], x[rightBase]), leftBase, rightBase };
}

/** scipy.ndimage.gaussian_filter1d with mode 'nearest': beyond the ends the end values go on. */
export function gaussian(values: number[], sigma: number): number[] {
  const radius = Math.trunc(4 * sigma + 0.5);
  const weights = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-0.5 * ((i - radius) / sigma) ** 2));
  const total = weights.reduce((s, w) => s + w, 0);
  const last = values.length - 1;
  return values.map((_, at) => weights.reduce(
    (s, w, i) => s + w * values[Math.min(Math.max(at + i - radius, 0), last)], 0) / total);
}
