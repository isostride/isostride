/**
 * Where the ground is in the picture, and from when to when a foot is on it. Lengths are shares of the height of the picture
 * of a steadied runner, whose trunk is a quarter of it; down is more, as in the picture.
 */
import { median, percentile } from './signal';

/** Where a foot is: how far to the right of the hips, and how far down. */
export interface FootAt { time: number; along: number; down: number }

/** Of the places of both feet, the share above the ground: each is on it for about a third of the time. */
const ABOVE = 0.85;
/** The road turns in the picture while the camera follows the runner, by up to 5° in a second. In ms, to each side. */
const WINDOW = 1000;
/** A foot this near to the ground counts for where it is; the points of a foot that stands stay within a third of it. */
const NEAR = 0.02;
/** More than 15° is no road, but a skeleton that is wrong. */
const STEEPEST = Math.tan(15 * Math.PI / 180);
/** Fewer places than these do not tell. */
const ENOUGH = 20;

/**
 * How much further down the ground is for each step to the right, at each of the times. A road that comes nearer to the camera
 * or a phone that is not held level make it slope by up to 12° in the picture: a foot that stands behind the hips then
 * is higher than one that is about to land ahead of them.
 */
export function slopes(times: number[], feet: FootAt[]): number[] {
  let from = 0, to = 0, slope = 0;
  return times.map(t => {
    while (from < feet.length && feet[from].time < t - WINDOW) from++;
    while (to < feet.length && feet[to].time <= t + WINDOW) to++;
    const near = feet.slice(from, to);
    if (near.length < ENOUGH) return slope;
    const weights = near.map(f => (1 - ((f.time - t) / WINDOW) ** 2) ** 2);
    slope = Math.max(-STEEPEST, Math.min(STEEPEST, slopeOf(near, weights, slope)));
    return slope;
  });
}

/** The line under the feet: first with most of the places above it, then through those that are near to it. */
function slopeOf(feet: FootAt[], weights: number[], start: number): number {
  let slope = start, level = percentile(feet.map(f => f.down - start * f.along), ABOVE * 100);
  const fit = (weight: (under: number) => number) => {
    let n = 0, x = 0, y = 0, xx = 0, xy = 0;
    feet.forEach(({ along, down }, i) => {
      const w = weights[i] * weight(down - level - slope * along);
      n += w; x += w * along; y += w * down; xx += w * along * along; xy += w * along * down;
    });
    const spread = n * xx - x * x;
    if (!(spread > 1e-9 * n * n)) return false;
    const before = slope;
    slope = (n * xy - x * y) / spread;
    level = (y - slope * x) / n;
    return Math.abs(slope - before) > 1e-5;
  };
  for (let i = 0; i < 60 && fit(under => (under > 0 ? ABOVE : 1 - ABOVE) / Math.max(Math.abs(under), 0.003)); i++);
  for (let i = 0; i < 20 && fit(under => Math.max(0, 1 - (under / NEAR) ** 2) ** 2); i++);
  return slope;
}

/** So far above where it stands a foot lands and leaves the ground: about 4 and 3 cm. The points are inside the shoe, and it sinks in. */
const LANDS = 0.0185, LEAVES = 0.014;
/**
 * A foot that stands goes back under the hips as fast as the runner goes ahead. Before it lands it hangs a few centimetres
 * over the ground for some frames, but goes back at less than this share of that; after it has left it slows down.
 */
const LANDED = 0.7, LEFT = 0.35;
/** Around a frame, to tell how fast the foot goes there. In ms, to each side; a frame at least. */
const AROUND = 40;
/** Of a foot that stands, in heights per ms: 1.5 km/h. Who is slower than that runs on the spot, and only the height tells. */
const SLOWEST = 0.0002;
/** In ms: with frames further apart, below 14 a second, the speed at one of them is that over more than a contact, and only the height tells. */
const APART = 70;
/** In ms: a foot is in the air for longer before it lands again, so frames further apart than this are not of one contact. */
const SWING = 250;
/**
 * In ms: from so far about its lowest place it is read where a foot stands and how fast it goes. One that is hidden from one contact
 * to the next seems to stay low all the way, and was taken for a contact of 0.7 s. With 150 the contacts of films spread by a fifth more.
 */
const ABOUT = 200;

/** The last frame before a gap in the film, or its end, one way from a place. */
function beforeGap(times: number[], place: number, way: number): number {
  let i = place;
  while (i + way >= 0 && i + way < times.length && Math.abs(times[i + way] - times[i]) <= SWING) i += way;
  return i;
}

/** How fast a value changes at a place in the list. */
function speedAt(times: number[], values: number[], place: number): number {
  let from = place, to = place;
  while (from > 0 && (from === place || times[place] - times[from - 1] <= AROUND)) from--;
  while (to < times.length - 1 && (to === place || times[to + 1] - times[place] <= AROUND)) to++;
  let n = 0, t = 0, v = 0, tt = 0, tv = 0;
  for (let i = from; i <= to; i++) { const at = times[i] - times[place]; n++; t += at; v += values[i]; tt += at * at; tv += at * values[i]; }
  return (n * tv - t * v) / (n * tt - t * t);
}

/**
 * From where to where a foot is on the ground around the place where it is lowest, between the places of the lists.
 * Against what the eye sees in films at 25 to 50 frames per second, landings were off by -5 ± 9 ms and toe-offs by 2 ± 16.
 * @param down how far down it is, over level ground
 * @param along how far to the right of the hips
 */
export function contactOf(times: number[], down: number[], along: number[], lowest: number): { left: number; right: number } {
  const first = beforeGap(times, lowest, -1), end = beforeGap(times, lowest, 1) + 1;
  const { left, right } = contactIn(times.slice(first, end), down.slice(first, end), along.slice(first, end), lowest - first);
  return { left: first + left, right: first + right };
}

/**
 * The same in a piece of film without gaps. No NaN and no place outside the lists must come up here: with them V8 14.6 (Node 26)
 * compiled the loops wrong, and in up to 23 of 60 fresh processes contacts ended elsewhere.
 */
function contactIn(times: number[], down: number[], along: number[], lowest: number): { left: number; right: number } {
  const last = down.length - 1;
  let a = lowest, b = lowest;
  while (a > 0 && down[a - 1] >= down[lowest] - 2 * LANDS) a--;
  while (b < last && down[b + 1] >= down[lowest] - 2 * LANDS) b++;
  const near = down.slice(a, b + 1).map((_, i) => a + i).filter(i => Math.abs(times[i] - times[lowest]) <= ABOUT);
  const usual = times[last] - times[0] <= APART * last && last > 0 ? median(near.map(i => speedAt(times, along, i))) : 0;
  const speed = (i: number) => Math.abs(usual) > SLOWEST ? speedAt(times, along, i) / usual : 1, standing = near.filter(i => speed(i) >= LANDED);
  // Where it stands: the lowest frame alone is lower than that, by chance
  const stands = median(standing.map(i => down[i])), lands = stands - LANDS, leaves = stands - LEAVES;
  // From the nearest of them that is on the ground for both ends, not the lowest: over frames without the foot that was one of the contact before
  a = b = standing.filter(i => down[i] >= leaves).reduce((p, i) => Math.abs(i - lowest) < Math.abs(p - lowest) ? i : p);
  /** How far it is from a frame on the ground to the next one, which is not: to what falls below its least first. */
  const until = (on: number, off: number, height: number, share: number) => {
    const h = down[on], g = down[off], s = speed(on), r = speed(off);
    return Math.min(g < height ? (h - height) / (h - g) : 1, r < share ? (s - share) / (s - r) : 1);
  };
  while (a > 0 && down[a - 1] >= lands && speed(a - 1) >= LANDED) a--;
  while (b < last && down[b + 1] >= leaves && speed(b + 1) >= LEFT) b++;
  // Not `b === last ? last : b + until(...)`: that is what was compiled wrong most often
  return { left: a - (a === 0 ? 0 : until(a, a - 1, lands, LANDED)), right: b + (b === last ? 0 : until(b, b + 1, leaves, LEFT)) };
}
