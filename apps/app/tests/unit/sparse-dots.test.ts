import { describe, expect, it } from 'vitest';
import { sparseDots } from '@/components/RunChart';

const line = (n: number, at: number[]) => Array.from({ length: n }, (_, i) => (at.includes(i) ? 170 : null));
const points = (y: (number | null)[], step: number) => y.map((v, i): [number, number] | null => (v === null ? null : [i * step, v]));

describe('A metric measured for a few seconds of a run is seen on its chart', () => {
  it('A dot in the middle of each stretch too short for a line', () => {
    const y = line(300, [40, 41, 42, 200]);
    expect(sparseDots(y, points(y, 2))).toEqual([[82, 170], [400, 170]]);
    // Zoomed in the stretch is a line, the single window still a dot
    expect(sparseDots(y, points(y, 20))).toEqual([[4000, 170]]);
  });

  it('None for a metric of the whole run, however broken', () => {
    const y = Array.from({ length: 300 }, (_, i) => (i % 7 ? 170 : null));
    expect(sparseDots(y, points(y, 2))).toEqual([]);
    expect(sparseDots([], [])).toEqual([]);
  });

  it('A stretch at the end of what is drawn', () => {
    const y = line(300, [299]);
    expect(sparseDots(y, points(y, 2))).toEqual([[598, 170]]);
  });
});
