import { afterEach, describe, expect, it, vi } from 'vitest';
import { framesCsv, frameTimes, loadModel, MODELS } from '@isostride/core/motion';

describe('Times of the frames', () => {
  const close = (a: number[], b: number[]) => { expect(a).toHaveLength(b.length); a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6)); };

  it('A video trimmed on the phone is shown from its first frame kept, at 0', () => {
    const { written, shown } = frameTimes([-0.03, 0.015, 0.075, 0.045, 0.105]);
    close(written, [0.015, 0.045, 0.075, 0.105]);
    close(shown, [0, 0.03, 0.06, 0.09]);
  });

  it('A video that only starts late keeps its times', () => {
    close(frameTimes([0.5, 0.533, 0.567]).shown, [0.5, 0.533, 0.567]);
    // A rounding below zero is no trimming
    close(frameTimes([-0.0001, 0.0333]).shown, [-0.0001, 0.0333]);
  });

  it('Of two frames at one time one is left, so that no speed is measured in no time', () => {
    const { shown } = frameTimes([0, 0, 0.033, 0.033, 0.067]);
    close(shown, [0, 0.033, 0.067]);
    expect(frameTimes([])).toEqual({ written: [], shown: [] });
  });
});

describe('Tables to export', () => {
  it('Words are written without the pictures behind them, numbers as they are', () => {
    expect(framesCsv([{ n: 1.5, strike: 'Heel strike ⚠️', other: 'Forefoot / Midfoot 🌿', none: null, on: true, list: [1, 2] }] as never)).toBe('n,strike,other,none,on,list\n1.5,Heel strike,Forefoot / Midfoot,,True,"[1,2]"\n');
  });
});

describe('Networks kept in the browser', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('One kept that cannot be read, or was damaged, is fetched again', async () => {
    vi.stubGlobal('location', { href: 'https://app.isostride.com/motion' });
    for (const arrayBuffer of [async () => { throw new DOMException('away', 'NotReadableError'); }, async () => new Uint8Array(3).buffer]) {
      const removed = vi.fn(async () => true), asked = vi.fn(async () => ({ ok: false, status: 404 }));
      vi.stubGlobal('caches', { open: async () => ({ match: async () => ({ arrayBuffer }), delete: removed }) });
      vi.stubGlobal('fetch', asked);
      await expect(loadModel('depth', () => undefined)).rejects.toThrow('HTTP 404');
      expect(asked).toHaveBeenCalledWith(`/models/${MODELS.depth.file}`);
      expect(removed).toHaveBeenCalled();
    }
  });
});
