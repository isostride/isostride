/** The frames for the picture of a whole run in one. */
import type { LandingTag } from './gait';

/** The middle of each contact, from a landing to the toe-off of the same foot, as places in the list of frame metrics. */
export function contactsOf(events: [place: number, tag: LandingTag][]): number[] {
  const middles = events.flatMap(([from, tag], i) => {
    if (tag === 'TL' || tag === 'TR') return [];
    const off = events.slice(i).find(([, t]) => t === `T${tag}`);
    return [Math.round((from + (off?.[0] ?? from)) / 2)];
  });
  return [...new Set(middles)].sort((a, b) => a - b);
}

/** Without the runner: at each pixel the middle value of the frames, red, green and blue apart. */
export function background(frames: Uint8ClampedArray[]): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(frames[0].length), n = frames.length;
  const values = new Uint8Array(n), middle = n >> 1;
  for (let i = 0; i < out.length; i++) {
    if (i % 4 === 3) { out[i] = 255; continue; }
    for (let k = 0; k < n; k++) values[k] = frames[k][i];
    values.sort();
    out[i] = n % 2 ? values[middle] : (values[middle - 1] + values[middle]) >> 1;
  }
  return out;
}
