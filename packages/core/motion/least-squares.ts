/**
 * Nonlinear least squares within bounds: the Trust Region Reflective method of
 * scipy.optimize.least_squares (`trf_bounds`, with derivatives by finite differences).
 * A port, step for step: where the solver stops depends on the way it went.
 *
 * After SciPy, © 2001-2002 Enthought, Inc., 2003 SciPy Developers, BSD-3-Clause.
 */
type Vector = Float64Array;

export interface Problem {
  /** Writes the residuals at x. */
  residuals(x: Vector, out: Vector): void;
  count: number;          // of the residuals
  start: ArrayLike<number>;
  lower: ArrayLike<number>;
  upper: ArrayLike<number>;
  maxEvaluations: number; // of the residuals, those for the derivatives not counted
  tolerance?: number;     // of the cost, the step and the gradient
}

export interface Solution { x: Vector; cost: number; evaluations: number; converged: boolean }

const EPS = Number.EPSILON;

export function leastSquares(problem: Problem): Solution {
  const { count: m, maxEvaluations, tolerance = 1e-8 } = problem;
  const lb = Float64Array.from(problem.lower), ub = Float64Array.from(problem.upper);
  const evaluate = (x: Vector) => {
    const f = new Float64Array(m);
    problem.residuals(x, f);
    return f;
  };

  let x = inside(Float64Array.from(problem.start), lb, ub, 1e-10);
  let f = evaluate(x), evaluations = 1;
  let cost = 0.5 * dot(f, f);
  let J = derivatives(evaluate, x, f, lb, ub);
  let g = J.map(column => dot(column, f));
  let { v, dv } = distances(x, g, lb, ub);
  let radius = Math.sqrt(x.reduce((s, xi, i) => s + xi * xi / v[i], 0)) || 1;
  let alpha = 0, converged = false;

  while (true) {
    ({ v, dv } = distances(x, g, lb, ub));
    const steepest = g.reduce((s, gi, i) => Math.max(s, Math.abs(gi * v[i])), 0);
    if (steepest < tolerance) converged = true;
    if (converged || evaluations >= maxEvaluations) break;

    // Variables scaled by the distance to the bound they move towards
    const d = Float64Array.from(v, Math.sqrt);
    const quadratic: Quadratic = {
      J: J.map((column, i) => column.map(value => value * d[i])),
      diagonal: Float64Array.from(g, (gi, i) => gi * dv[i]),
      g: Float64Array.from(g, (gi, i) => gi * d[i]),
    };
    const factors = decompose(quadratic, m);
    const theta = Math.max(0.995, 1 - steepest);

    let reduction = -1;
    while (reduction <= 0 && evaluations < maxEvaluations) {
      const trust = trustRegionStep(factors, radius, alpha);
      alpha = trust.alpha;
      const { step, scaled, predicted } = selectStep(x, quadratic, trust.p, d, radius, lb, ub, theta);
      const next = inside(x.map((xi, i) => xi + step[i]), lb, ub, 0);
      const fNext = evaluate(next);
      evaluations++;
      const scaledNorm = norm(scaled);
      if (!fNext.every(Number.isFinite)) { radius = 0.25 * scaledNorm; continue; }

      const nextCost = 0.5 * dot(fNext, fNext);
      reduction = cost - nextCost;
      const ratio = predicted > 0 ? reduction / predicted : predicted === 0 && reduction === 0 ? 1 : 0;
      const nextRadius = ratio < 0.25 ? 0.25 * scaledNorm
        : ratio > 0.75 && scaledNorm > 0.95 * radius ? 2 * radius : radius;
      converged = reduction < tolerance * cost && ratio > 0.25
        || norm(step) < tolerance * (tolerance + norm(x));
      if (!converged) {
        alpha *= radius / nextRadius;
        radius = nextRadius;
      }
      if (reduction > 0) {
        x = next;
        f = fNext;
        cost = nextCost;
      }
      if (converged) break;
    }
    if (reduction > 0 && !converged) {
      J = derivatives(evaluate, x, f, lb, ub);
      g = J.map(column => dot(column, f));
    }
  }
  return { x, cost, evaluations, converged };
}

// ── Small vectors ────────────────────────────────────────────────────────────

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

const norm = (a: ArrayLike<number>) => Math.sqrt(dot(a, a));
const times = (a: Vector, k: number) => a.map(v => v * k);

/** J, column by column: J[i] says how the residuals change with x[i]. */
function derivatives(evaluate: (x: Vector) => Vector, x: Vector, f: Vector, lb: Vector, ub: Vector): Vector[] {
  return Array.from(x, (xi, i) => {
    let h = Math.sqrt(EPS) * (xi >= 0 ? 1 : -1) * Math.max(1, Math.abs(xi));
    if (xi + h < lb[i] || xi + h > ub[i]) {
      const below = xi - lb[i], above = ub[i] - xi;
      h = Math.abs(h) <= Math.max(below, above) ? -h : above >= below ? above : -below;
    }
    const moved = x.slice();
    moved[i] = xi + h;
    const change = moved[i] - xi;
    return evaluate(moved).map((value, k) => (value - f[k]) / change);
  });
}

// ── Bounds ───────────────────────────────────────────────────────────────────

/** Coleman-Li scaling: how far each variable is from the bound that its descent leads to. */
function distances(x: Vector, g: ArrayLike<number>, lb: Vector, ub: Vector) {
  const v = new Float64Array(x.length).fill(1), dv = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    if (g[i] < 0 && Number.isFinite(ub[i])) { v[i] = ub[i] - x[i]; dv[i] = -1; }
    if (g[i] > 0 && Number.isFinite(lb[i])) { v[i] = x[i] - lb[i]; dv[i] = 1; }
  }
  return { v, dv };
}

/** Moves what is on a bound (nearer than margin) strictly inside; the least possible for 0. */
function inside(x: Vector, lb: Vector, ub: Vector, margin: number): Vector {
  return x.map((xi, i) => {
    const low = margin * Math.max(1, Math.abs(lb[i])), high = margin * Math.max(1, Math.abs(ub[i]));
    const below = xi - lb[i], above = ub[i] - xi;
    if (Number.isFinite(lb[i]) && below <= (margin ? Math.min(above, low) : 0))
      return margin ? lb[i] + low : neighbour(lb[i], 1);
    if (Number.isFinite(ub[i]) && above <= (margin ? Math.min(below, high) : 0))
      return margin ? ub[i] - high : neighbour(ub[i], -1);
    return xi;
  });
}

const bits = new DataView(new ArrayBuffer(8));
/** The next number that a double can hold, up (1) or down (-1). */
function neighbour(x: number, direction: 1 | -1): number {
  if (x === 0) return direction * Number.MIN_VALUE;
  bits.setFloat64(0, x);
  bits.setBigInt64(0, bits.getBigInt64(0) + BigInt(x > 0 ? direction : -direction));
  return bits.getFloat64(0);
}

/** How many times the step s fits before x meets a bound, and which variables meet it. */
function toBound(x: Vector, s: Vector, lb: Vector, ub: Vector): { times: number; hits: boolean[] } {
  const each = Array.from(s, (si, i) => si === 0 ? Infinity : Math.max((lb[i] - x[i]) / si, (ub[i] - x[i]) / si));
  const least = Math.min(...each);
  return { times: least, hits: each.map((t, i) => t === least && s[i] !== 0) };
}

// ── The model of the cost around x: g·p + ½|Jp|² + ½p·diagonal·p ─────────────

interface Quadratic { J: Vector[]; diagonal: Vector; g: Vector }

function multiply(J: Vector[], p: Vector): Vector {
  const out = new Float64Array(J[0].length);
  for (let i = 0; i < J.length; i++) {
    const column = J[i], pi = p[i];
    if (pi !== 0) for (let k = 0; k < out.length; k++) out[k] += column[k] * pi;
  }
  return out;
}

const weighted = (a: Vector, diagonal: Vector, b: Vector) => a.reduce((s, ai, i) => s + ai * diagonal[i] * b[i], 0);

function valueAt({ J, diagonal, g }: Quadratic, p: Vector): number {
  const Jp = multiply(J, p);
  return 0.5 * (dot(Jp, Jp) + weighted(p, diagonal, p)) + dot(p, g);
}

/** Lowest value for from + t·s, with t between low and high. */
function lowestAlong({ J, diagonal, g }: Quadratic, s: Vector, low: number, high: number, from?: Vector) {
  const Js = multiply(J, s);
  const a = 0.5 * (dot(Js, Js) + weighted(s, diagonal, s));
  let b = dot(g, s), c = 0;
  if (from) {
    const Jf = multiply(J, from);
    b += dot(Jf, Js) + weighted(from, diagonal, s);
    c = 0.5 * dot(Jf, Jf) + dot(g, from) + 0.5 * weighted(from, diagonal, from);
  }
  const candidates = [low, high];
  if (a !== 0 && low < -0.5 * b / a && -0.5 * b / a < high) candidates.push(-0.5 * b / a);
  return candidates.map(t => ({ t, value: t * (a * t + b) + c }))
    .reduce((best, next) => next.value < best.value ? next : best);
}

/**
 * The step of the trust region if it stays inside the bounds. Else the best of three:
 * that step cut at the bound, the same reflected from the bound, and straight down.
 */
function selectStep(
  x: Vector, quadratic: Quadratic, pScaled: Vector, d: Vector, radius: number, lb: Vector, ub: Vector, theta: number,
): { step: Vector; scaled: Vector; predicted: number } {
  const real = (scaled: Vector) => scaled.map((v, i) => v * d[i]);
  const p = real(pScaled);
  if (x.every((xi, i) => xi + p[i] >= lb[i] && xi + p[i] <= ub[i]))
    return { step: p, scaled: pScaled, predicted: -valueAt(quadratic, pScaled) };

  const cut = toBound(x, p, lb, ub);
  const direction = pScaled.map((v, i) => cut.hits[i] ? -v : v);
  const onBound = times(pScaled, cut.times);
  const toRadius = leaveTrustRegion(onBound, direction, radius);
  const toNext = toBound(x.map((xi, i) => xi + p[i] * cut.times), real(direction), lb, ub).times;
  const most = Math.min(toNext, toRadius);
  const low = most > 0 ? (1 - theta) * cut.times / most : 0;
  const high = most > 0 ? (most === toNext ? theta * toNext : toRadius) : -1;
  let reflected: Vector | null = null, reflectedValue = Infinity;
  if (low <= high) {
    const { t, value } = lowestAlong(quadratic, direction, low, high, onBound);
    reflected = direction.map((v, i) => v * t + onBound[i]);
    reflectedValue = value;
  }

  const short = times(onBound, theta);
  const shortValue = valueAt(quadratic, short);

  const down = times(quadratic.g, -1);
  const downRadius = radius / norm(down), downBound = toBound(x, real(down), lb, ub).times;
  const { t, value: downValue } = lowestAlong(quadratic, down, 0, downBound < downRadius ? theta * downBound : downRadius);

  const [scaled, value] = shortValue < reflectedValue && shortValue < downValue ? [short, shortValue]
    : reflected && reflectedValue < shortValue && reflectedValue < downValue ? [reflected, reflectedValue]
      : [times(down, t), downValue];
  return { step: real(scaled), scaled, predicted: -value };
}

/** t > 0 for which |x + t·s| is the radius. */
function leaveTrustRegion(x: Vector, s: Vector, radius: number): number {
  const a = dot(s, s), b = dot(x, s), c = dot(x, x) - radius ** 2;
  const root = Math.sqrt(b * b - a * c);
  const q = -(b + (b < 0 ? -root : root));
  return Math.max(q / a, c / q);
}

// ── The step that lowers the model most within the radius ────────────────────

/** Singular values s of the scaled J with the diagonal below it, their directions, and s·Uᵀf. */
interface Factors { s: number[]; directions: Vector[]; suf: number[]; fullRank: boolean }

function decompose({ J, diagonal, g }: Quadratic, m: number): Factors {
  const n = J.length;
  const rows = J.map((column, i) => {
    const extended = new Float64Array(m + n);
    extended.set(column);
    extended[m + i] = Math.sqrt(diagonal[i]);
    return extended;
  });
  // The triangle R of QR has the singular values of the whole and is much smaller.
  // Turning its rows until they are at right angles leaves s·direction in each.
  const vectors = triangle(rows);
  orthogonalise(vectors);
  const s = vectors.map(norm);
  const largest = Math.max(...s);
  // Below the rounding error a value is zero and its direction noise: nothing pulls that way
  const kept = s.map((_, i) => i).filter(i => s[i] > EPS * largest);
  const directions = kept.map(i => times(vectors[i], 1 / s[i]));
  return {
    s: kept.map(i => s[i]), directions, suf: directions.map(v => dot(v, g)),
    fullRank: m >= n && Math.min(...s) > EPS * m * largest,
  };
}

/** Householder QR of a matrix given by columns; the rows of R. */
function triangle(columns: Vector[]): Vector[] {
  const n = columns.length, size = columns[0].length;
  for (let k = 0; k < n; k++) {
    const a = columns[k];
    let length = 0;
    for (let i = k; i < size; i++) length += a[i] * a[i];
    length = Math.sqrt(length);
    if (length === 0) continue;
    const corner = a[k] > 0 ? -length : length;
    const scale = corner * (corner - a[k]);   // half of |a - corner·e|²
    a[k] -= corner;
    for (let j = k + 1; j < n; j++) {
      const b = columns[j];
      let along = 0;
      for (let i = k; i < size; i++) along += a[i] * b[i];
      along /= scale;
      for (let i = k; i < size; i++) b[i] -= along * a[i];
    }
    a[k] = corner;
  }
  return columns.map((_, row) => Float64Array.from(columns, (column, j) => j >= row ? column[row] : 0));
}

/** One-sided Jacobi: turns pairs of vectors until each pair is at a right angle. */
function orthogonalise(vectors: Vector[]) {
  const n = vectors.length;
  for (let sweep = 0, turned = true; turned && sweep < 40; sweep++) {
    turned = false;
    for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
      const a = vectors[i], b = vectors[j];
      let aa = 0, bb = 0, ab = 0;
      for (let k = 0; k < n; k++) { aa += a[k] * a[k]; bb += b[k] * b[k]; ab += a[k] * b[k]; }
      if (ab === 0 || Math.abs(ab) <= EPS * Math.sqrt(aa * bb)) continue;
      turned = true;
      const zeta = (bb - aa) / (2 * ab);
      const t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
      const c = 1 / Math.sqrt(1 + t * t), s = c * t;
      for (let k = 0; k < n; k++) {
        const ak = a[k];
        a[k] = c * ak - s * b[k];
        b[k] = s * ak + c * b[k];
      }
    }
  }
}

function trustRegionStep({ s, directions, suf, fullRank }: Factors, radius: number, startAlpha: number) {
  const combine = (alpha: number) => {
    const p = new Float64Array(directions[0].length);
    directions.forEach((v, j) => {
      const share = suf[j] / (s[j] * s[j] + alpha);
      for (let i = 0; i < p.length; i++) p[i] -= v[i] * share;
    });
    return p;
  };
  /** How far the step for alpha leaves the radius, and its derivative. */
  const excess = (alpha: number) => {
    let squares = 0, slope = 0;
    for (let j = 0; j < s.length; j++) {
      const denominator = s[j] * s[j] + alpha;
      squares += (suf[j] / denominator) ** 2;
      slope += suf[j] ** 2 / denominator ** 3;
    }
    const length = Math.sqrt(squares);
    return { phi: length - radius, slope: -slope / length };
  };

  if (fullRank) {
    const p = combine(0);
    if (norm(p) <= radius) return { p, alpha: 0 };
  }
  let upper = norm(suf) / radius, lower = 0;
  if (fullRank) {
    const { phi, slope } = excess(0);
    lower = -phi / slope;
  }
  const middle = () => Math.max(0.001 * upper, Math.sqrt(lower * upper));
  let alpha = !fullRank && startAlpha === 0 ? middle() : startAlpha;
  for (let i = 0; i < 10; i++) {
    if (alpha < lower || alpha > upper) alpha = middle();
    const { phi, slope } = excess(alpha);
    if (phi < 0) upper = alpha;
    const ratio = phi / slope;
    lower = Math.max(lower, alpha - ratio);
    alpha -= (phi + radius) * ratio / radius;
    if (Math.abs(phi) < 0.01 * radius) break;
  }
  const p = combine(alpha);
  return { p: times(p, radius / norm(p)), alpha };
}
