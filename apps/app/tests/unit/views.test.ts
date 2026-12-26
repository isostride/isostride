import { describe, expect, it } from 'vitest';
import { blockKeysOf, chartKeysOf, secondsOf, selectedLaps, selectedPairs, selectedSeconds, selectionOf, windowSeriesOf } from '@isostride/core/blocks';
import { OTHER, aggregate, computeTrend, effortsOfTrends, linkRule, metricsShown, metricsUsed, readComparison, runAsEffort, seriesFieldsOf, seriesOfField, splitAt, tileQuery } from '@isostride/core/compare';
import { KNOWN_METRICS } from '@isostride/core/kernel';
import { binOf, correlation, countIn, heatCells, histogramBins, relationOf, stepTicks } from '@isostride/core/stats';
import { days, inst } from '../support/instances';
import { syntheticRun } from '../support/synthetic';

const KEYS = blockKeysOf(['speed', 'heartRate', 'cadence', 'efficiency'].map((k) => KNOWN_METRICS[k]));
const read = (q: string, first = 'speed') => readComparison(new URLSearchParams(q), KEYS, first);

/** What the Compare and the Run screens draw and the MCP server tells an agent, by the same code. */
describe('A comparison read from its link', () => {
  it('Nothing said: over time, the first metric, each effort, evened out', () => {
    expect(read('items=b:x:0', 'heartRate')).toMatchObject({ kind: 'time', views: ['time', 'dist', 'rel'], metrics: ['heartRate'], axes: { dx: 'heartRate', dy: null, rx: 'speed', ry: 'heartRate' }, field: null, of: null, cut: null, by: 'effort', bins: null, evened: true });
  });

  it('The view, the axes, the series and the points it names; what it cannot hold is passed over', () => {
    const l = read('v=dist&m=cadence,speed,nope&dx=heartRate&dy=speed&series=tags.surface&si=b1&cut=7.5&agg=week&bins=20&pace=raw');
    expect(l).toMatchObject({ kind: 'dist', metrics: ['speed', 'cadence'], axes: { dx: 'heartRate', dy: 'speed' }, field: 'tag:surface', of: 'b1', cut: 7.5, by: 'week', bins: 20, evened: false });
    expect(metricsShown(l)).toEqual(['heartRate', 'speed']);
    expect(metricsUsed(l)).toEqual(['speed', 'cadence', 'heartRate']);
    expect(read('agg=year&bins=15&cut=&series=item&dx=speed&dy=speed')).toMatchObject({ by: 'effort', bins: null, cut: null, field: null, axes: { dy: null } });
    // A relation is never evened out; a link of before with the axes swapped; the tab A/B of before a distribution.
    expect(read('v=rel&m=speed,heartRate&sw=1')).toMatchObject({ kind: 'rel', axes: { rx: 'speed', ry: 'heartRate' }, evened: false });
    expect(metricsShown(read('v=rel&rx=heartRate&ry=heartRate'))).toEqual(['speed', 'heartRate']);
    expect(read('tab=ab').kind).toBe('dist');
    // Of the views kept only.
    expect(read('v=rel&views=time,dist').kind).toBe('time');
  });

  it('A rule in the link is a segment of its own; a code that is none is not', () => {
    expect(linkRule('nonsense')).toBeNull();
  });

  it('A tile keeps the view it was pinned from: read again, it is the same comparison', () => {
    for (const q of ['v=dist&dx=heartRate&series=tags.surface&si=b1&cut=7.5&agg=week&bins=20&pace=raw', 'v=rel&rx=speed&ry=heartRate', 'agg=month', '']) {
      const link = read(`items=b:x:0&m=heartRate&${q}`);
      const tile = tileQuery(new URLSearchParams(`items=b:x:0&m=heartRate&a=an-1&${q}`), 'b:x:0', ['heartRate']);
      expect(tile).not.toContain('an-1');
      expect(read(tile)).toEqual(link);
    }
  });
});

describe('The series of a comparison', () => {
  const d = days('2026-08-03', 8);
  const efforts = d.map((day, k) => inst(day, { pace: 300, metrics: { heartRate: 150 + k }, run: { shoes: k % 2 ? 'Shoes B' : 'Shoes A' } }));
  const byId = new Map(efforts.map((i) => [i.id, i]));
  const series = effortsOfTrends([['heartRate', computeTrend(efforts, 'def', 'heartRate', {}, false)], ['power', undefined]], false);

  it('The efforts in the order of time, with their values', () => {
    expect(series.map((e) => e.values.heartRate)).toEqual([150, 151, 152, 153, 154, 155, 156, 157]);
  });

  it('Split by a field of two values or more, named by them', () => {
    expect(seriesFieldsOf(efforts)).toContain('shoes');
    expect(seriesFieldsOf(efforts.filter((_, k) => k % 2 === 0))).not.toContain('shoes');
    expect(splitAt('shoes', efforts, 3)).toBeNull();
    const split = seriesOfField(series, (id) => byId.get(id), 'shoes', null);
    expect(split.map((s) => [s.label, s.efforts.length])).toEqual([['Shoes A', 4], ['Shoes B', 4]]);
    expect(aggregate(split[0].efforts, ['heartRate'], 'run').map((p) => p.mean.heartRate)).toEqual([150, 152, 154, 156]);
    // Seven values or more: the rest together, under their own name; an effort not known has none.
    const many = seriesOfField(series, (id) => { const i = byId.get(id); return i && { ...i, context: { ...i.context, run: { ...i.context.run, shoes: id } } }; }, 'shoes', null);
    expect(many.at(-1)).toMatchObject({ key: OTHER, label: 'other' });
    expect(seriesOfField(series, () => undefined, 'shoes', null).map((s) => s.label)).toEqual(['not set']);
  });
});

describe('The bins of a chart', () => {
  it('A histogram has bins of the metric’s own width on its multiples, or as many as asked', () => {
    const values = Array.from({ length: 101 }, (_, i) => 140 + i / 10);
    const own = histogramBins(values, { minSpan: 5, binWidth: 2 });
    expect([own.lo % 2, (own.hi - own.lo) / own.n]).toEqual([0, 2]);
    expect(countIn(own, values).reduce((a, b) => a + b, 0)).toBe(101);
    expect(histogramBins(values, { minSpan: 5, bins: 10 }).n).toBe(10);
    expect(histogramBins(values, { minSpan: 5 }).n).toBe(20);
    expect(histogramBins(values, { minSpan: 5, binWidth: 0.0001 }).n).toBeLessThanOrEqual(400);
    expect(heatCells(values, { minSpan: 5, binWidth: 0.01 }).n).toBeLessThanOrEqual(41);
    expect(heatCells(values, { minSpan: 5 }).n).toBe(16);
    expect([binOf(own, -1e9), binOf(own, 1e9)]).toEqual([0, own.n - 1]);
    expect(countIn(own, [NaN])).toEqual(new Array(own.n).fill(0));
  });

  it('One metric against another: each bin’s mean and deviation, a bin too thin left out', () => {
    const points = Array.from({ length: 60 }, (_, i) => ({ x: 270 + i, y: 170 - i / 2 }));
    const r = relationOf([points, [{ x: 300, y: 150 }]], { minSpan: 20, steps: [5, 10, 15] }, { minSpan: 10 }, 2)!;
    expect(r.step).toBe(5);
    expect(r.bins[1]).toEqual([]);
    const bin = r.bins[0].find((b) => b.a === 280)!;
    expect(bin).toMatchObject({ b: 285, n: 5, mean: 164 });
    expect(bin.sd).toBeCloseTo(Math.sqrt(2.5) / 2, 9);
    expect(correlation(points)).toBeCloseTo(-1, 9);
    expect(correlation([])).toBeNull();
    expect(correlation([{ x: 1, y: 1 }, { x: 1, y: 2 }])).toBeNull();
    expect(relationOf([[{ x: 1, y: 1 }]], { minSpan: 1 }, { minSpan: 1 }, 2)).toBeNull();
    expect(stepTicks(0, 100, undefined, 4)).toEqual([0, 25, 50, 75, 100]);
  });
});

describe('A selection of a run', () => {
  // A warm-up, then three reps of 5 minutes with two minutes of jogging after each.
  const legs = [[600, 330, 140], [300, 240, 165], [120, 420, 140], [300, 240, 168], [120, 420, 140], [300, 240, 171], [120, 420, 140]];
  const ends = legs.reduce<number[]>((out, [s]) => [...out, (out.at(-1) ?? 0) + s], []);
  const legAt = (t: number) => legs[ends.findIndex((e) => t < e)];
  const run = syntheticRun(ends.at(-1)!, (t) => ({ speed: 1000 / legAt(t)[1], heartRate: legAt(t)[2] }), legs.map(([s, pace], k) => ({ start: ends[k] - s, end: ends[k], duration: s, distance: (s / pace) * 1000 }) as never));
  const seconds = secondsOf(run);
  const end = run.samples.t.at(-1)!;

  it('By values: the seconds and the windows within them', () => {
    const all = selectionOf(run, seconds, 0, end);
    expect([all.keep, all.secs]).toEqual([null, null]);
    const fast = selectionOf(run, seconds, 0, end, { heartRate: [{ min: 160, max: null }] });
    expect(fast.metrics.heartRate!.min).toBeGreaterThanOrEqual(160);
    expect(selectedSeconds(seconds, fast).heartRate.every((v) => v >= 160)).toBe(true);
    expect(selectedSeconds(seconds, all).heartRate.length).toBeGreaterThan(selectedSeconds(seconds, fast).heartRate.length);
    const pairs = selectedPairs(run, windowSeriesOf(run), fast, 'speed', 'heartRate');
    expect(pairs.length).toBeGreaterThan(10);
    expect(selectedPairs(run, windowSeriesOf(run), fast, 'speed', 'nope')).toEqual([]);
  });

  it('Its laps one by one, the work told from the rest, one it cuts by the part in it', () => {
    const all = selectedLaps(run, selectionOf(run, seconds, 0, end), ['heartRate'], { cut: false });
    expect(all.map((l) => l.work)).toEqual([false, true, false, true, false, true, false]);
    expect(all.filter((l) => l.work).map((l) => Math.round(l.values[0]!))).toEqual([165, 168, 171]);
    expect(all.map((l) => l.part)).toEqual(new Array(7).fill(false));
    // After a rep the heart rate fell to the jog's within the first minute; after the warm-up nothing is told.
    expect(all.map((l) => l.recovery)).toEqual([null, null, 25, null, 28, null, 31]);
    const some = selectedLaps(run, selectionOf(run, seconds, 700, 1300), ['heartRate', 'power'], { end: true });
    expect(some.map((l) => [l.lap, l.part, l.work])).toEqual([[1, true, true], [2, false, false], [3, true, true]]);
    expect(some[0].values).toEqual([165, null]);
  });

  it('A run added whole is one effort of its means', () => {
    expect(chartKeysOf(run)).toContain('efficiency');
    const e = runAsEffort(run, ['heartRate']);
    expect(e.id).toBe('run:synthetic');
    expect(e.values.heartRate).toBeGreaterThan(140);
  });
});
