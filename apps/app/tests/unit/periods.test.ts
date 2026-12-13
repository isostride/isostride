import { describe, expect, it } from 'vitest';
import { aggregateFacts, columnOrder, firstDay, nextStart, periodStart, periodsCsv, periodsOf, pivot, type Fact, type PivotNode } from '@isostride/core/analysis';
import { axisDefs, keeps, NO_FILTER } from '@isostride/core/statistics';
import { DEFAULT_VALUES, measureOf, parseValues, valueId, type Sources } from '@isostride/core/statistics';
import type { IndexedRun } from '@isostride/core/kernel';

/** A run at 7:00 local time on a day. */
const run = (day: string, km: number, minutes: number, hr: number | null = null, load: number | null = null): IndexedRun => ({
  id: day, startTime: new Date(`${day}T07:00:00`).toISOString(), file: `${day}.fit`, device: 'COROS PACE 4',
  distance: km * 1000, duration: minutes * 60, avgSpeed: (km * 1000) / (minutes * 60), avgHeartRate: hr,
  temperature: null, hasGps: true, laps: 1, metrics: ['speed', 'heartRate'], algorithmVersion: 1, load,
});
const sources = (s: Partial<Sources>): Sources => ({ runs: [], measurements: [], days: [], loadUnit: 'TRIMP', markers: () => [], modelThresholds: () => ({ thresholdPace: [], thresholdPower: [] }), ...s });
const facts = (...xs: [string, number][]): Fact[] => xs.map(([day, value]) => ({ day, value }));

describe('Analysis by period', () => {
  it('Periods start on a Monday, the 1st of a month or of January', () => {
    expect(periodStart('2026-12-10', 'week')).toBe('2026-12-07');
    expect(periodStart('2026-12-06', 'week')).toBe('2026-11-30');
    expect(periodStart('2026-12-10', 'month')).toBe('2026-12-01');
    expect(periodStart('2026-12-10', 'year')).toBe('2026-01-01');
    expect(nextStart('2026-12-28', 'week')).toBe('2027-01-04');
    expect(nextStart('2026-12-01', 'month')).toBe('2027-01-01');
  });

  it('Every period from the first fact to today, the last one in progress', () => {
    expect(periodsOf('2026-11-25', '2026-12-10', 'week')).toEqual([
      { start: '2026-11-23', end: '2026-11-29', partial: false },
      { start: '2026-11-30', end: '2026-12-06', partial: false },
      { start: '2026-12-07', end: '2026-12-13', partial: true },
    ]);
    expect(periodsOf(null, '2026-12-10', 'week')).toEqual([]);
    expect(firstDay([facts(['2027-01-04', 1]), facts(['2026-10-02', 1])], '2026-12-10')).toBe('2026-10-02');
  });

  it('Each aggregate of a period; a count or a sum of an empty one is zero, any other unknown', () => {
    const periods = periodsOf('2026-11-01', '2026-12-10', 'month');
    const fs = facts(['2026-11-03', 10], ['2026-11-10', 4], ['2026-11-20', 7]);
    const of = (agg: Parameters<typeof aggregateFacts>[2]) => aggregateFacts(fs, periods, agg);
    expect(of('count')).toEqual([3, 0]);
    expect(of('sum')).toEqual([21, 0]);
    expect(of('mean')).toEqual([7, null]);
    expect(of('median')).toEqual([7, null]);
    expect(of('min')).toEqual([4, null]);
    expect(of('max')).toEqual([10, null]);
    expect(of('first')).toEqual([10, null]);
    expect(of('last')).toEqual([7, null]);
  });

  it('The change from the last period before it with a fact', () => {
    const periods = periodsOf('2026-09-01', '2026-12-10', 'month');
    const weight = facts(['2026-09-03', 72], ['2026-09-20', 71], ['2026-11-05', 70]);
    expect(aggregateFacts(weight, periods, 'mean')).toEqual([71.5, null, 70, null]);
    expect(aggregateFacts(weight, periods, 'change')).toEqual([null, null, -1.5, null]);
  });

  it('The mean heart rate weighed by time, the mean pace by distance', () => {
    const s = sources({ runs: [run('2026-11-23', 10, 50, 150), run('2026-11-25', 5, 30, 130)] });
    const periods = periodsOf('2026-11-23', '2026-11-29', 'week');
    // (150 × 50 + 130 × 30) / 80 min, not the mean of the two runs' means (140).
    expect(aggregateFacts(measureOf('hr')!.facts(s), periods, 'mean')[0]).toBeCloseTo(142.5);
    // 80 min over 15 km.
    expect(aggregateFacts(measureOf('pace')!.facts(s), periods, 'mean')[0]).toBeCloseTo(320);
    expect(aggregateFacts(measureOf('distance')!.facts(s), periods, 'max')).toEqual([10000]);
    expect(aggregateFacts(measureOf('runs')!.facts(s), periods, 'count')).toEqual([2]);
  });

  it('A run without a load is no fact of the load; a weighing is one of the weight', () => {
    const s = sources({ runs: [run('2026-12-08', 8, 40), run('2026-12-09', 5, 30, null, 40)], measurements: [{ day: '2026-12-01', kind: 'weight', value: 70.4 }] });
    expect(measureOf('load')!.facts(s)).toEqual([{ day: '2026-12-09', value: 40, run: s.runs[1] }]);
    expect(measureOf('weight')!.facts(s)).toEqual([{ day: '2026-12-01', value: 70.4 }]);
  });

  it('The fitness markers are facts of the day their week ends, a week without one none', () => {
    const week = (day: string, cs: number | null, cp: number | null) => ({ end: day, day, cs, dPrime: cs && 200, cp, wPrime: cp && 18000, runs: 4, vdot: 50, predictions: [{ distance: 5000, seconds: 1200 }] });
    const s = sources({ markers: () => [week('2026-11-29', 4, 300), week('2026-12-06', null, null), week('2026-12-10', 4.2, 310)] });
    expect(measureOf('cs')!.facts(s)).toEqual([{ day: '2026-11-29', value: 250 }, { day: '2026-12-10', value: 1000 / 4.2 }]);
    expect(measureOf('cp')!.facts(s).map((f) => f.value)).toEqual([300, 310]);
    expect(measureOf('p5k')!.facts(s).map((f) => f.value)).toEqual([1200, 1200, 1200]);
    expect(measureOf('cs')!.usual).toBe('last');
    expect(measureOf('cs')!.invert).toBe(true);
  });

  it('A threshold is what the Log holds, and the model\'s at the runs where it holds none', () => {
    const s = sources({
      measurements: [{ day: '2026-11-01', kind: 'thresholdPace', value: 270 }, { day: '2026-11-20', kind: 'thresholdPace', value: null }],
      modelThresholds: () => ({ thresholdPace: [{ day: '2026-11-25', value: 262 }], thresholdPower: [] }),
    });
    expect(measureOf('thresholdPace')!.facts(s)).toEqual([{ day: '2026-11-01', value: 270 }, { day: '2026-11-25', value: 262 }]);
    expect(measureOf('thresholdPace')!.efforts).toBe(true);
    expect(measureOf('weight')!.efforts).toBeFalsy();
  });

  it('The values a link holds: those it does not know left out, each once', () => {
    expect(parseValues('load.sum,hr.sum,nope.mean,load.sum,weight.change')!.map(valueId)).toEqual(['load.sum', 'weight.change']);
    expect(parseValues(null)).toBeNull();
    expect(DEFAULT_VALUES.map(valueId)).toContain('load.sum');
  });

  it('The periods as CSV, a row each, a column a value', () => {
    const periods = periodsOf('2026-12-08', '2026-12-10', 'week');
    expect(periodsCsv(periods, [{ key: 'load_sum', values: [60] }, { key: 'hr_mean', values: [null] }])).toBe('start,end,partial,load_sum,hr_mean\n2026-12-07,2026-12-13,1,60,\n');
  });

  describe('As a pivot', () => {
    const shod = (r: IndexedRun, shoes: string | null, workoutType: string | null = null) => ({ ...r, shoes, workoutType });
    const runs = [
      shod(run('2026-11-02', 10, 50, 150, 80), 'Pegasus', 'easy'), shod(run('2026-11-20', 6, 30, 140, 40), 'Vaporfly', 'tempo'),
      shod(run('2026-12-03', 8, 40, 145, 60), 'Pegasus', 'tempo'), shod(run('2026-12-05', 5, 28, 150, 30), null, 'easy'),
    ];
    const s = sources({ runs, measurements: [{ day: '2026-11-15', kind: 'weight', value: 71 }, { day: '2026-12-01', kind: 'weight', value: 70 }] });
    const defs = axisDefs(null);
    const axes = (facts: Fact<IndexedRun>[], ...keys: string[]) => keys.map((k) => defs.find((d) => d.key === k)!.build({ facts, today: '2026-12-10', options: null }));
    const TODAY = '2026-12-10';
    /** Each leaf and group of the rows with its cells, the columns in the table's order. */
    const table = (p: ReturnType<typeof pivot>, vi = 0) => {
      const cols = columnOrder(p.cols);
      const out: [string, (number | null)[]][] = [];
      const walk = (n: PivotNode) => { for (const c of n.children) { out.push([c.key.replace(/\u001f/g, '>'), cols.map((col) => p.cell(vi, c, col))]); walk(c); } };
      walk(p.rows);
      out.push(['total', cols.map((col) => p.cell(vi, p.rows, col))]);
      return out;
    };

    it('Months by shoes: each cell, the totals of each row, column and of all; the runs with no shoes a member of their own', () => {
      const distance = measureOf('distance')!.facts(s);
      const p = pivot([{ facts: distance, aggregate: 'sum' }], axes(distance, 'month'), axes(distance, 'shoes'), TODAY);
      expect(p.cols.children.map((c) => c.path[0])).toEqual(['Pegasus', 'Vaporfly', '\u2205']);
      expect(table(p)).toEqual([
        ['2026-11-01', [10000, 6000, null, 16000].map((x) => x ?? 0)],
        ['2026-12-01', [8000, 0, 5000, 13000]],
        ['total', [18000, 6000, 5000, 29000]],
      ]);
    });

    it('A hierarchy of rows, workout type within the month, each month a subtotal of its own', () => {
      const distance = measureOf('distance')!.facts(s);
      const p = pivot([{ facts: distance, aggregate: 'sum' }], axes(distance, 'month', 'workoutType'), [], TODAY);
      expect(table(p)).toEqual([
        ['2026-11-01', [16000]], ['2026-11-01>easy', [10000]], ['2026-11-01>tempo', [6000]],
        ['2026-12-01', [13000]], ['2026-12-01>easy', [5000]], ['2026-12-01>tempo', [8000]],
        ['total', [29000]],
      ]);
    });

    it('A hierarchy of columns: each group of shoes its workout types, then its subtotal; the total last', () => {
      const distance = measureOf('distance')!.facts(s);
      const p = pivot([{ facts: distance, aggregate: 'sum' }], [], axes(distance, 'shoes', 'workoutType'), TODAY);
      expect(columnOrder(p.cols).map((c) => c.key.replace(/\u001f/g, '>'))).toEqual(['Pegasus>easy', 'Pegasus>tempo', 'Pegasus', 'Vaporfly>tempo', 'Vaporfly', '\u2205>easy', '\u2205', '']);
      expect(table(p)).toEqual([['total', [10000, 8000, 18000, 6000, 6000, 5000, 5000, 29000]]]);
    });

    it('Levels of time hold every period of the days, an empty one too, each within its year', () => {
      const weight = measureOf('weight')!.facts(s);
      const p = pivot([{ facts: weight, aggregate: 'count' }], axes(weight, 'year', 'month'), [], TODAY);
      expect(p.rows.children.map((c) => c.path[0])).toEqual(['2026-01-01']);
      expect(p.rows.children[0].children.map((c) => c.path[1])).toEqual(['2026-11-01', '2026-12-01']);
      const weeks = pivot([{ facts: weight, aggregate: 'count' }], axes(weight, 'week'), [], TODAY);
      expect(weeks.rows.children.length).toBe(5);
    });

    it('A value of a day is in no member of the runs: a weighing splits by time only', () => {
      const weight = measureOf('weight')!.facts(s);
      const all = [...weight, ...measureOf('distance')!.facts(s)];
      const byShoes = pivot([{ facts: weight, aggregate: 'mean' }], axes(all, 'month'), axes(all, 'shoes'), TODAY);
      expect(table(byShoes).map(([, cells]) => cells.every((c) => c === null))).toEqual([true, true, true]);
      expect(table(pivot([{ facts: weight, aggregate: 'mean' }], axes(all, 'month'), [], TODAY))).toEqual([['2026-11-01', [71]], ['2026-12-01', [70]], ['total', [70.5]]]);
    });

    it('A change along the level of time, among the members of one group; none along a dimension of the runs', () => {
      const hr = measureOf('hr')!.facts(s);
      const byMonth = pivot([{ facts: hr, aggregate: 'change' }], axes(hr, 'month'), axes(hr, 'shoes'), TODAY);
      const pegasus = byMonth.cols.children[0];
      expect(byMonth.cell(0, byMonth.rows.children[1], pegasus)).toBe(-5);
      expect(byMonth.cell(0, byMonth.rows, byMonth.cols)).toBeNull();
      const byShoes = pivot([{ facts: hr, aggregate: 'change' }], axes(hr, 'shoes'), [], TODAY);
      expect(byShoes.rows.children.map((c) => byShoes.cell(0, c, byShoes.cols))).toEqual([null, null, null]);
    });

    it('A change across the groups of time: December before January in a year › month', () => {
      const w = sources({ measurements: [{ day: '2025-12-10', kind: 'weight', value: 72 }, { day: '2026-01-10', kind: 'weight', value: 71 }] });
      const weight = measureOf('weight')!.facts(w);
      const p = pivot([{ facts: weight, aggregate: 'change' }], axes(weight, 'year', 'month'), [], '2026-01-20');
      const january = p.rows.children[1].children[0];
      expect(january.path).toEqual(['2026-01-01', '2026-01-01']);
      expect(p.cell(0, january, p.cols)).toBe(-1);
      // The years themselves: 2026's mean less 2025's.
      expect(p.cell(0, p.rows.children[1], p.cols)).toBe(-1);
    });

    it('The days of the week, Monday first, of every fact', () => {
      const weight = measureOf('weight')!.facts(s);
      const p = pivot([{ facts: weight, aggregate: 'count' }], axes(weight, 'weekday'), [], TODAY);
      // 15 Nov 2026 was a Sunday, 1 Dec a Tuesday: every day of the week shows, a level of time.
      expect(p.rows.children.map((c) => [c.path[0], p.cell(0, c, p.cols)])).toEqual([['1', 0], ['2', 1], ['3', 0], ['4', 0], ['5', 0], ['6', 0], ['7', 1]]);
    });

    it('The filter keeps the runs by their dimensions and every fact by the dates', () => {
      const f = { ...NO_FILTER, dateFrom: '2026-11-10', by: { shoes: { in: ['Pegasus'] } } };
      expect(measureOf('distance')!.facts(s).filter((x) => keeps(f, x)).map((x) => x.value)).toEqual([8000]);
      expect(measureOf('weight')!.facts(s).filter((x) => keeps(f, x)).map((x) => x.value)).toEqual([71, 70]);
    });
  });
});
