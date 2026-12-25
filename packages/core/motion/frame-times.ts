/**
 * The times of a video's frames, as players show them, from those written in the file (seconds, in any order).
 * `written` finds a frame in the file, `shown` is when it is seen; both in the order shown.
 *
 * Trimmed on the phone, a video still holds the frames before its start, with times below zero: players leave them out.
 * The start may lie between two frames, and then the first one kept is shown from 0, not from the part of a frame it is
 * late by, and all after it by as much earlier. A video that only starts late keeps its times. Of two frames at one time
 * the second is left out: nothing moves in no time.
 */
export function frameTimes(packets: number[]): { written: number[]; shown: number[] } {
  const all = [...packets].sort((a, b) => a - b), kept = all.filter(t => t >= -0.0005);
  const written = kept.filter((t, i) => i === 0 || t - kept[i - 1] > 0.0001);
  const shift = kept.length < all.length ? written[0] ?? 0 : 0;
  return { written, shown: written.map(t => t - shift) };
}
