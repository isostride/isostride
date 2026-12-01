import { describe, expect, it } from 'vitest';
import { fitNames } from '@/components/RunChart';

describe('names of the blocks over the run chart', () => {
  it('keeps names that have room whole', () => {
    expect(fitNames([{ name: 'Tempo', x: 200 }, { name: 'Strides', x: 400 }], 50).map((n) => n.text)).toEqual(['Tempo', 'Strides']);
  });
  it('cuts a name short of room with an ellipsis, so it does not run into the one before', () => {
    const [a, b] = fitNames([{ name: 'Reps of 3 × 10 min, any layout', x: 300 }, { name: '10-minute effort', x: 370 }], 50);
    expect(a.text).toBe('Reps of 3 × 10 min, any layout');
    expect(b.text.endsWith('…')).toBe(true);
    expect(b.text.length * 6).toBeLessThanOrEqual(370 - (300 + 8));
    expect(b.full).toBe('10-minute effort');
  });
  it('leaves out a name with too little room', () => {
    expect(fitNames([{ name: 'Long name here', x: 300 }, { name: 'Another', x: 320 }], 50).map((n) => n.full)).toEqual(['Long name here']);
  });
});
