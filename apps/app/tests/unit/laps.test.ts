import { describe, expect, it } from 'vitest';
import { lapAt, lapEnd, lapTrend, selectedLaps, workLaps, type Selection } from '@isostride/core/blocks';
import { exactDomain } from '@/components/chartZoom';
import { syntheticRun } from '../support/synthetic';

/** A lap of 3 min at a pace, s/km. */
const v = (pace: number) => ({ distance: (180 * 1000) / pace, duration: 180 });

describe('Laps of a run one by one', () => {
  it('Work laps told from the rest between them', () => {
    // A warm-up, 3 min reps at about 3:45 /km with jogs at 6:00 between, a cool-down.
    const speeds = [v(330), v(226), v(360), v(224), v(365), v(228), v(358), v(222), v(340)];
    expect(workLaps(speeds)).toEqual([false, true, false, true, false, true, false, true, false]);
    // Laps of one effort (a steady run's kilometres): every one of them work.
    expect(workLaps([v(300), v(296), v(305), v(299)])).toEqual([true, true, true, true]);
    // Too few to tell, and a lap of no distance.
    expect(workLaps([v(300), v(200)])).toEqual([true, true]);
    expect(workLaps([v(300), { distance: 0, duration: 0 }, v(296), v(301)])).toEqual([true, false, true, true]);
    // A stub at the end (12 s, 30 m) neither work nor moving the split: the warm-up the rest, the tempo and the reps the work.
    const stub = { distance: 30, duration: 12 };
    expect(workLaps([v(328), { distance: 5260, duration: 1500 }, v(262), v(254), stub])).toEqual([false, true, true, true, false]);
  });

  it('A lap chosen is that lap, also a short one and the last of a run paused before it was saved', () => {
    // 10 min, a stride of 15 s, and a last lap that ends 2 min after the last record.
    const ends = [600, 615, 1035], total = 915, run = syntheticRun(total + 1, () => ({ speed: 3 }));
    run.laps = ends.map((end, i) => { const start = i ? ends[i - 1] : 0; return { start, end, duration: Math.min(end, total) - start, distance: 3 * (Math.min(end, total) - start) }; });
    expect(lapEnd(run, run.laps[2])).toBe(total);
    run.laps.forEach((lap, i) => {
      const [from, to] = exactDomain([lap.start, lap.end], total);
      expect([from, to], `lap ${i + 1}`).toEqual([lap.start, Math.min(lap.end, total)]);
      expect(lapAt(run, from, to)).toBe(i);
    });
    expect(lapAt(run, 0, 599)).toBe(-1);
    expect(selectedLaps(run, { from: 615, to: total, keep: null } as unknown as Selection, ['speed']).map((l) => l.part)).toEqual([false]);
  });

  it('Trend of a metric over the work laps', () => {
    const work = [false, true, false, true, false, true, false, true];
    // The reps' heart rate rising 170, 172, 174, 176: from 170 to 176, +3.5 %; the jogs' 140 left out.
    const hr = lapTrend([140, 170, 140, 172, 140, 174, 140, 176], work)!;
    expect(hr.first).toBeCloseTo(170);
    expect(hr.last).toBeCloseTo(176);
    expect(hr.change).toBeCloseTo(3.53, 1);
    // Fewer than 3 work laps of a value: none.
    expect(lapTrend([140, 170, 140, null, 140, null, 140, 176], work)).toBeNull();
  });
});
