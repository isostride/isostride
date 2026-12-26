import { describe, expect, it } from 'vitest';
import { MAX_SERIES, OTHER, aggregate, binWidthOf, bucketOf, seriesByValue, timeDomain, trendOf, type SeriesEffort } from '@isostride/core/compare';

/**
 * Compare's series and what a point is (the runner's choices: no verdict, every view aggregated,
 * up to 6 series and the rest "other").
 */
describe('Series and aggregation', () => {
  const at = (day: string, h = 8) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime();
  const e = (id: string, runId: string, day: string, pace: number, hr: number | null = 150): SeriesEffort => ({ id, runId, t: at(day), values: { speed: pace, heartRate: hr } });
  // Two efforts of one run on Monday 2 Nov, one on Wednesday 4 Nov, one on Monday 9 Nov, one on 2 Dec.
  const efforts = [e('a', 'r1', '2026-11-02', 300, 150), e('b', 'r1', '2026-11-02', 310, 160), e('c', 'r2', '2026-11-04', 290, null), e('d', 'r3', '2026-11-09', 280, 140), e('f', 'r4', '2026-12-02', 270, 145)];

  it('Efforts gathered by effort, run, week or month', () => {
    expect(aggregate(efforts, ['speed'], 'effort')).toHaveLength(5);
    const runs = aggregate(efforts, ['speed', 'heartRate'], 'run');
    expect(runs).toHaveLength(4);
    // The run of two efforts: their mean and spread.
    expect(runs[0]).toMatchObject({ n: 2, mean: { speed: 305, heartRate: 155 } });
    expect(runs[0].sd.speed).toBeCloseTo(7.07, 1);
    // A metric an effort lacks is left out of its point's mean; none at all, none.
    expect(runs[1].mean.heartRate).toBeNull();
    const weeks = aggregate(efforts, ['speed'], 'week');
    expect(weeks.map((p) => p.n)).toEqual([3, 1, 1]);
    expect(new Date(weeks[0].t).getDay()).toBe(4); // the middle of the week: Thursday noon
    expect(aggregate(efforts, ['speed'], 'month').map((p) => p.n)).toEqual([4, 1]);
    expect(bucketOf(efforts[0], 'week')).toBe(bucketOf(efforts[2], 'week'));
  });

  it('Every point is within the time the chart spans, whatever it gathers', () => {
    // The last effort on 2 December: its month is drawn at the middle of December.
    for (const by of ['effort', 'run', 'week', 'month'] as const) {
      const [from, to] = timeDomain(efforts.map((x) => x.t), by)!;
      for (const p of aggregate(efforts, ['speed'], by)) { expect(p.t, by).toBeGreaterThan(from); expect(p.t, by).toBeLessThan(to); }
    }
    expect(timeDomain([], 'month')).toBeUndefined();
  });

  it('A field makes up to 6 series, the rest together', () => {
    const shoes = Array.from({ length: 9 }, (_, k) => ({ shoe: `S${k}`, n: 10 - k })).flatMap(({ shoe, n }) => Array.from({ length: n }, () => shoe));
    const series = seriesByValue(shoes, (s) => s);
    expect(series).toHaveLength(MAX_SERIES);
    expect(series.slice(0, 5).map((s) => s.key)).toEqual(['S0', 'S1', 'S2', 'S3', 'S4']);
    expect(series[5]).toMatchObject({ key: OTHER });
    expect(series[5].efforts).toHaveLength(5 + 4 + 3 + 2);
    // As many values as series: none put together.
    expect(seriesByValue(['a', 'b', 'a'], (s) => s).map((s) => s.key)).toEqual(['a', 'b']);
  });

  it('A series\' trend over time, with its noise', () => {
    const points = aggregate(efforts, ['speed'], 'effort');
    const f = trendOf(points, 'speed')!;
    expect(f.v1).toBeLessThan(f.v0);
    expect(f.noise).toBeGreaterThanOrEqual(0);
    expect(trendOf(points.slice(0, 2), 'speed')).toBeNull();
  });

  it('A distribution\'s bins of the metric\'s own width', () => {
    // Heart rate zones 114, 133, 152, 171 bpm: an eighth of 19 bpm, made round: 2.5 bpm.
    expect(binWidthOf([114, 133, 152, 171], 10)).toBe(2.5);
    // Pace zones 30 s apart, its steps whole seconds: an eighth, 3.75 s, made 5 s.
    expect(binWidthOf([360, 330, 300, 270], 20, [5, 10, 15, 30, 60])).toBe(5);
    // No zones: an eighth of the least range its axis shows (cadence 6 spm: 0.75, made 1).
    expect(binWidthOf(undefined, 6)).toBe(1);
    expect(binWidthOf([], 0)).toBeUndefined();
    // The runner's own width from Settings, whatever the zones.
    expect(binWidthOf([114, 133, 152, 171], 10, undefined, 1)).toBe(1);
    expect(binWidthOf(undefined, 20, undefined, 3)).toBe(3);
    expect(binWidthOf(undefined, 6, undefined, 0)).toBe(1);
  });
});

describe('widths of a bin in Settings', () => {
  it('keeps positive numbers, and the default with nothing set', async () => {
    const { parseBins, DEFAULT_BINS } = await import('@isostride/core/settings');
    expect(parseBins(undefined)).toEqual(DEFAULT_BINS);
    expect(DEFAULT_BINS).toEqual({ heartRate: 1, power: 1 });
    // Set, even emptied: Auto for every metric left out.
    expect(parseBins({})).toEqual({});
    expect(parseBins({ heartRate: 2, power: -1, speed: 'x', cadence: 0.5 })).toEqual({ heartRate: 2, cadence: 0.5 });
  });
});

describe('what the Log shows, in Settings › Screens', () => {
  it('shows the measurements and the plan unless kept off', async () => {
    const { parseLog, DEFAULT_LOG } = await import('@isostride/core/settings');
    expect(DEFAULT_LOG).toEqual({ measurements: true, plan: true, videos: true });
    expect(parseLog(undefined)).toEqual(DEFAULT_LOG);
    expect(parseLog('off')).toEqual(DEFAULT_LOG);
    expect(parseLog({ plan: false })).toEqual({ measurements: true, plan: false, videos: true });
    // Only false turns one off: anything else kept there shows it.
    expect(parseLog({ measurements: false, plan: 0, videos: false })).toEqual({ measurements: false, plan: true, videos: false });
  });

  it('keeps the choice in the data folder beside the rest of the screens', async () => {
    const { DEFAULT_LOG, readScreens, writeScreens } = await import('@isostride/core/settings');
    const { makeDataFolder } = await import('../support/fixtures');
    const folder = await makeDataFolder([]);
    // Nothing kept yet: both shown.
    expect((await readScreens(folder)).log).toEqual(DEFAULT_LOG);
    const file = await readScreens(folder);
    await writeScreens(folder, { ...file, log: { measurements: false, plan: true, videos: false } });
    const back = await readScreens(folder);
    expect(back.log).toEqual({ measurements: false, plan: true, videos: false });
    expect(back.run).toEqual(file.run);
  });
});
