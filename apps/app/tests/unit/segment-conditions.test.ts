import { describe, expect, it } from 'vitest';
import { EMPTY_CONDITIONS, conditionsFromStored } from '@isostride/core/blocks';
import { NO_BOUNDS, boundsOf, filterOf, withBounds } from '@/app/segments/conditions';

describe('Segment conditions on any metric', () => {
  it('The editor\'s rows kept as one list: a range a measure and a check', () => {
    let c = withBounds(EMPTY_CONDITIONS, 'speed|avg', { min: 240, max: 260 });
    c = withBounds(c, 'heartRate|every', { min: null, max: 160 });
    c = withBounds(c, 'distance', { min: 3000, max: null });
    expect(c.measures).toEqual([{ metric: 'speed', on: 'avg', min: 240, max: 260 }, { metric: 'heartRate', on: 'every', min: null, max: 160 }, { metric: 'distance', on: 'total', min: 3000, max: null }]);
    // One per metric and way, changed in its place.
    c = withBounds(EMPTY_CONDITIONS, 'power|avg', { min: 300, max: null });
    c = withBounds(c, 'cadence|every', { min: 170, max: null });
    c = withBounds(c, 'power|avg', { min: 310, max: 330 });
    expect(c.measures).toEqual([{ metric: 'power', on: 'avg', min: 310, max: 330 }, { metric: 'cadence', on: 'every', min: 170, max: null }]);
    expect(boundsOf(c, 'cadence|every')).toEqual({ min: 170, max: null });
    expect(boundsOf(c, 'cadence|avg')).toEqual(NO_BOUNDS);
    // Taken away, nothing is left.
    c = withBounds(withBounds(c, 'power|avg', NO_BOUNDS), 'cadence|every', NO_BOUNDS);
    expect(c.measures).toEqual([]);
  });

  it('A segment kept with the fields of before reads as the list', () => {
    const kept = conditionsFromStored({ metric: 'power', metricMin: 300, metricMax: 350, hrMin: 150, alwaysPaceMax: 330, measures: [{ metric: 'cadence', min: 170, max: null, every: true }, { metric: 'heartRate', min: null, max: 180, stat: 'max' }] });
    expect(boundsOf(kept, 'power|avg')).toEqual({ min: 300, max: 350 });
    expect(boundsOf(kept, 'speed|every')).toEqual({ min: null, max: 330 });
    expect(boundsOf(kept, 'cadence|every')).toEqual({ min: 170, max: null });
    expect(kept.measures).toContainEqual({ metric: 'heartRate', on: 'max', min: null, max: 180 });
    expect(withBounds(kept, 'power|avg', NO_BOUNDS).measures.some((m) => m.metric === 'power')).toBe(false);
  });

  it('A range on a measure\'s value is checked on one statistic: another chosen takes its place', () => {
    let c = withBounds(EMPTY_CONDITIONS, 'heartRate|avg', { min: 150, max: null }, 'max');
    expect(c.measures).toEqual([{ metric: 'heartRate', on: 'max', min: 150, max: null }]);
    expect(filterOf(c, 'heartRate|avg')).toEqual({ min: 150, max: null, stat: 'max' });
    c = withBounds(c, 'heartRate|avg', { min: 150, max: null }, 'avg');
    expect(c.measures).toEqual([{ metric: 'heartRate', on: 'avg', min: 150, max: null }]);
  });
});
