import { describe, expect, it } from 'vitest';
import { addRange, coversRange, keptStretches, rangeStats, removeRange, windowsInRanges } from '@/lib/blocks';
import { viewFromParams, viewToParams, type RunView } from '@/components/runView';
import { syntheticRun } from '../support/synthetic';

const PACE = (s: number) => 1000 / s;
const KEYS = new Set(['speed', 'heartRate', 'cadence']);
const PREFS: RunView = { range: null, slots: ['speed', 'heartRate', 'cadence', null], focus: null, layout: 'bands', axis: 'time', smooth: true, blocks: false, map: null };

/**
 * A selection by values on the Run screen (the runner's "na kazdym wykresie chce miec mozlisoc przesuwania linii poziomowej,
 * gora i dol, tak aby przyciac selection ... nie w osi x tylko y", 1 Dec 2026, answered "Filtr wartości", "Wszystkie naraz (i)").
 */
describe('Selection by values', () => {
  // 5 minutes at 5:00 /km and 140 bpm, 5 at 4:00 /km and 160 bpm, 5 more at 5:00 /km and 145 bpm.
  const run = syntheticRun(900, (t) => (t < 300 ? { speed: PACE(300), heartRate: 140, cadence: 170 }
    : t < 600 ? { speed: PACE(240), heartRate: 160, cadence: 180 } : { speed: PACE(300), heartRate: 145, cadence: 172 }));

  it('Statistics of the moments every range keeps', () => {
    // Nothing set: every window counts, no mask.
    expect(windowsInRanges(run, {})).toBeNull();
    expect(windowsInRanges(run, { heartRate: [] })).toBeNull();
    // Heart rate 150 and above: the fast 5 minutes only.
    const fast = windowsInRanges(run, { heartRate: [{ min: 150, max: null }] })!;
    const stats = rangeStats(run, 0, 900, fast);
    expect(stats.seconds).toBe(300);
    expect(stats.distance).toBeCloseTo(1250, -1);
    expect(stats.metrics.speed!.avg).toBeCloseTo(240, 0);
    expect(stats.metrics.heartRate).toMatchObject({ min: 160, max: 160 });
    expect(keptStretches(run, fast)).toEqual([{ from: 300, to: 600 }]);
    // Two ranges at once: both must hold (pace slower than 4:30 and heart rate up to 142: the first 5 minutes).
    const both = windowsInRanges(run, { speed: [{ min: 270, max: null }], heartRate: [{ min: null, max: 142 }] })!;
    expect(keptStretches(run, both)).toEqual([{ from: 0, to: 300 }]);
    // With a stretch selected too: the moments kept within it.
    expect(rangeStats(run, 0, 450, fast).seconds).toBe(150);
    // A range nothing reaches: no metric, no time.
    const none = windowsInRanges(run, { heartRate: [{ min: 190, max: null }] })!;
    expect(rangeStats(run, 0, 900, none)).toMatchObject({ seconds: 0, metrics: {} });
    // Two ranges of one metric (zones picked apart): either keeps (140 and 160, not 145).
    const apart = windowsInRanges(run, { heartRate: [{ min: null, max: 142 }, { min: 150, max: null }] })!;
    expect(keptStretches(run, apart)).toEqual([{ from: 0, to: 600 }]);
  });

  it('Zones picked one by one', () => {
    // Z2 and Z3 next to one another make one range; Z5 apart stays apart; Z2 dropped leaves Z3.
    const z2 = { min: 120, max: 135 };
    const z3 = { min: 135, max: 150 };
    const z5 = { min: 165, max: null };
    let list = addRange(addRange([], z2), z3);
    expect(list).toEqual([{ min: 120, max: 150 }]);
    list = addRange(list, z5);
    expect(list).toEqual([{ min: 120, max: 150 }, { min: 165, max: null }]);
    expect([coversRange(list, z2), coversRange(list, z3), coversRange(list, { min: 150, max: 165 })]).toEqual([true, true, false]);
    list = removeRange(list, z2);
    expect(list).toEqual([{ min: 135, max: 150 }, { min: 165, max: null }]);
    expect(removeRange(removeRange(list, z3), z5)).toEqual([]);
  });

  it('Ranges kept in the link', () => {
    const view: RunView = { ...PREFS, values: { heartRate: [{ min: 120, max: 135 }, { min: 150, max: 165 }], speed: [{ min: null, max: 280.5 }] } };
    const link = viewToParams('r', view);
    expect(link.get('y')).toBe('heartRate~120~135~150~165,speed~~280.5');
    expect(viewFromParams(new URLSearchParams(link.toString()), PREFS, KEYS).values).toEqual(view.values);
    // What does not read is left out: an unknown metric, a reversed range, no bound at all.
    expect(viewFromParams(new URLSearchParams('y=power~1~2,heartRate~170~150,cadence~~,speed~x~300'), PREFS, KEYS).values).toEqual({ speed: [{ min: null, max: 300 }] });
    // No range: no y in the link.
    expect(viewToParams('r', { ...PREFS, values: {} }).has('y')).toBe(false);
    expect(viewFromParams(new URLSearchParams('y=heartRate~1~2~3'), PREFS, KEYS).values).toEqual({});
    // The chart's kind in the link: a distribution, or one metric against another (an unknown metric: over time).
    expect(viewToParams('r', { ...PREFS, chart: { kind: 'rel', x: 'heartRate', y: 'speed' } }).get('c')).toBe('rel~heartRate~speed');
    expect(viewFromParams(new URLSearchParams('c=rel~heartRate~speed'), PREFS, KEYS).chart).toEqual({ kind: 'rel', x: 'heartRate', y: 'speed' });
    expect(viewFromParams(new URLSearchParams('c=dist'), PREFS, KEYS).chart).toEqual({ kind: 'dist' });
    expect(viewFromParams(new URLSearchParams('c=rel~nope~speed'), PREFS, KEYS).chart).toBeUndefined();
  });
});
