import { describe, expect, it } from 'vitest';
import { UNEVEN_PACE, endOf, hrRecovery, levelledRun, rangeStats, speedLevel, trendPer10Min, zoneShares } from '@isostride/core/blocks';
import { runMean } from '@isostride/core/compare';
import { slotsFor } from '@/app/run/metrics';
import { syntheticRun } from '../support/synthetic';

const PACE = (s: number) => 1000 / s;

describe('Statistics of a selection', () => {
  it('A metric of a video has one average on the screen of the run and in Comparisons', () => {
    // 8 s of 165 in one window, 4 s of 185 over the edge of two
    const run = syntheticRun(600, (t) => ({ speed: 3, 'video.cadence': t >= 121 && t < 129 ? 165 : t >= 308 && t < 312 ? 185 : null }));
    const of = rangeStats(run, 0, 600).metrics['video.cadence']!;
    expect(of.avg).toBeCloseTo((8 * 165 + 4 * 185) / 12, 6);
    expect(of.avg).toBeCloseTo(runMean(run, 'video.cadence')!, 6);
    expect([of.min, of.max]).toEqual([165, 185]);
    // Of a part, and of the windows a range of values keeps
    expect(rangeStats(run, 300, 310).metrics['video.cadence']).toMatchObject({ min: 185, avg: 185, max: 185 });
    expect(rangeStats(run, 0, 600, run.windows.start.map((s) => s === 120)).metrics['video.cadence']!.avg).toBe(165);
    expect(rangeStats(run, 0, 100).metrics['video.cadence']).toBeUndefined();
  });

  it('Statistics of a selected stretch', () => {
    // 10 minutes at 5:00 /km and 140 bpm, then 10 minutes at 4:00 /km and 160 bpm.
    const run = syntheticRun(1200, (t) => (t < 600
      ? { speed: PACE(300), heartRate: 140, cadence: 170, altitude: 100 + t / 60 }
      : { speed: PACE(240), heartRate: 160, cadence: 180, altitude: 110 - (t - 600) / 60 }));
    const second = rangeStats(run, 600, 1200);
    expect(second.seconds).toBe(600);
    expect(second.distance).toBeCloseTo(2500, 0);
    const pace = second.metrics.speed!;
    expect(pace.min).toBeCloseTo(240, 0);
    expect(pace.max).toBeCloseTo(240, 0);
    expect(pace.avg).toBeCloseTo(240, 0);
    expect(second.metrics.heartRate).toMatchObject({ min: 160, avg: 160, max: 160, trend: 0 });
    expect(second.metrics.cadence!.avg).toBe(180);
    expect(second.metrics.altitude!.max).toBeLessThanOrEqual(110);
    // A metric with no value in the run is left out.
    expect(second.metrics.power).toBeUndefined();

    // Nothing selected: the whole run; the average pace from the mean speed, 4:27 /km.
    const whole = rangeStats(run, 0, 1200);
    expect(whole.distance).toBeCloseTo(4500, -1);
    expect(Math.round(whole.metrics.speed!.avg)).toBe(267);
    expect(whole.metrics.speed!.min).toBeCloseTo(240, 0);
    expect(whole.metrics.speed!.max).toBeCloseTo(300, 0);
    expect(whole.metrics.heartRate!.avg).toBeCloseTo(150, 0);
    expect(whole.metrics.efficiency!.min).toBeLessThan(whole.metrics.efficiency!.max);

    // A whole lap: its distance, moving time and pace as the watch gives them, as the list of laps shows them, not the windows'.
    const lapped = { ...run, laps: [{ start: 0, end: 600, duration: 590, distance: 1990 }, { start: 600, end: 1200, duration: 600, distance: 2500 }] };
    const lap = rangeStats(lapped, 0, 600);
    expect(lap.distance).toBe(1990);
    expect(lap.moving).toBe(590);
    expect(lap.metrics.speed!.avg).toBeCloseTo((590 / 1990) * 1000, 6);
    // Not quite the lap: the windows'.
    expect(rangeStats(lapped, 0, 590).metrics.speed!.avg).toBeCloseTo(300, 0);

    // A watch whose speed field runs 1 % off its own distance (a COROS PACE 4 on 8 Dec 2026: the speed integrated to 6454 m, its
    // distance 6389 m): the mean pace is the distance over the moving time, the whole run's as the watch gives them, not 1 % faster.
    const off = { ...run, distance: 4500 / 1.01, duration: 1200, samples: { ...run.samples, distance: run.samples.distance!.map((d) => (d === null ? null : d / 1.01)) } };
    expect(rangeStats(off, 0, 1200).metrics.speed!.avg).toBeCloseTo((1200 / (4500 / 1.01)) * 1000, 6);
    // A selection's mean pace is the chart's, the windows' mean speed, between the line's min and max (the selection's mean
    // taken from the chart); levelled to the distance, the line and its mean 1 % slower.
    const part = rangeStats(off, 600, 1200).metrics.speed!;
    expect(part.avg).toBeCloseTo(240, 0);
    expect(part.avg - part.min).toBeGreaterThan(-1e-9);
    expect(part.max - part.avg).toBeGreaterThan(-1e-9);
    expect(rangeStats(levelledRun(off), 600, 1200).metrics.speed!.avg).toBeCloseTo(240 * 1.01, 0);

    // A selection whose edges fall inside 10 s windows (0:13–1:25 on 9 Dec 2026): its moving time from the samples, not whole
    // windows, never longer than the selection, and its mean pace the pace run there, not 4:04 /km against 3:36–3:40 on the chart.
    const odd = rangeStats(run, 613, 685);
    expect(odd.moving).toBeLessThanOrEqual(odd.seconds);
    expect(odd.moving).toBeCloseTo(72, 0);
    expect(odd.metrics.speed!.avg).toBeCloseTo(240, 0);

    // Levelled to its distance, the speed field tells the pace the mean does: the line no longer lies all above the mean
    // (the runner saw the whole chart above the mean line).
    expect(speedLevel(off)).toBeCloseTo(1 / 1.01, 3);
    const level = rangeStats(levelledRun(off), 600, 1200).metrics.speed!;
    expect(level.min).toBeCloseTo(level.avg, 0);
    expect(level.max).toBeCloseTo(level.avg, 0);
    expect(levelledRun(run)).toBe(run);

    // A stretch with only stops has no metrics.
    const stopped = syntheticRun(120, () => ({ speed: 0, heartRate: 100 }));
    expect(rangeStats(stopped, 0, 120).metrics).toEqual({});
  });
});

describe('End of a stretch', () => {
  it('The end of a rep, not its mean', () => {
    // A 3 min rep at 4:00 /km, the heart rate rising from 150 to 180 bpm; then a minute standing.
    const run = syntheticRun(240, (t) => (t < 180 ? { speed: PACE(240), heartRate: 150 + t / 6 } : { speed: 0, heartRate: 180 - (t - 180) / 2 }));
    // Its last 30 s: 175 to 180 bpm, 177.5 about; the mean of the rep 165.
    expect(endOf(run, 'heartRate', 0, 180)).toBeCloseTo(177.5, 0);
    expect(rangeStats(run, 0, 180).metrics.heartRate!.avg).toBeCloseTo(165, 0);
    expect(rangeStats(run, 0, 180).metrics.heartRate!.end).toBeCloseTo(177.5, 0);
    // The stop after it is no end: the rep and the stand together end where the rep does.
    expect(endOf(run, 'heartRate', 0, 240)).toBeCloseTo(177.5, 0);
    // Pace in s/km from the mean speed.
    expect(endOf(run, 'speed', 0, 180)).toBeCloseTo(240, 0);
    // A stretch under a minute: its second half (40 s: its last 20 s, 176.7 to 180 bpm).
    expect(endOf(run, 'heartRate', 140, 180)).toBeCloseTo(178.3, 0);
    // Only stops: none.
    expect(endOf(run, 'heartRate', 190, 240)).toBeNull();
  });

  it('Heart rate fall over a minute of rest', () => {
    // The rep ends at 180 s at 180 bpm, then the heart rate falls 0.5 bpm a second: 179.5 over the rep's last 5 s, 151.5 over
    // those before a minute of rest: 28 bpm.
    const run = syntheticRun(300, (t) => (t < 180 ? { speed: PACE(240), heartRate: 150 + t / 6 } : { speed: 1, heartRate: 180 - (t - 180) / 2 }));
    expect(hrRecovery(run, 180, 300)).toBeCloseTo(28, 0);
    // A rest under a minute: none.
    expect(hrRecovery(run, 180, 230)).toBeNull();
  });
});

describe('Trend of a selection', () => {
  it('Trend and decoupling of a stretch', () => {
    // 20 minutes at a steady 5:00 /km, the heart rate rising evenly from 140 to 160 bpm.
    const run = syntheticRun(1200, (t) => ({ speed: PACE(300), heartRate: 140 + (20 * t) / 1200 }));
    const s = rangeStats(run, 0, 1200);
    expect(s.metrics.heartRate!.trend).toBeCloseTo(10, 0);
    expect(Math.abs(s.metrics.speed!.trend!)).toBeLessThan(0.5);
    // The second half at 155 bpm against the first at 145: the pace decoupled from the heart rate by about 6.5 %.
    expect(s.decoupling).toBeCloseTo(6.5, 0);
    // The min and the max with where they occur: near the start and near the end.
    expect(s.metrics.heartRate!.minAt).toBeLessThan(30);
    expect(s.metrics.heartRate!.maxAt).toBeGreaterThan(1170);
    // Under a minute: no trend; no heart rate: no decoupling.
    expect(rangeStats(run, 100, 150).metrics.heartRate!.trend).toBeNull();
    expect(rangeStats(syntheticRun(600, () => ({ speed: PACE(300) })), 0, 600).decoupling).toBeNull();
    expect(trendPer10Min([0], [1])).toBeNull();
  });

  it('HR drift of an uneven stretch says little', () => {
    // The steady run: its pace does not vary; its drift is one to read.
    const steady = rangeStats(syntheticRun(1200, (t) => ({ speed: PACE(300), heartRate: 140 + (20 * t) / 1200 })), 0, 1200);
    expect(steady.paceVariation!).toBeLessThan(0.01);
    // Intervals: 3 min at 3:45 /km, 2 min at 6:00 /km, over and over; its pace varies far past an even run's.
    const reps = rangeStats(syntheticRun(1500, (t) => ({ speed: PACE(t % 300 < 180 ? 225 : 360), heartRate: t % 300 < 180 ? 170 : 140 })), 0, 1500);
    expect(reps.paceVariation!).toBeGreaterThan(UNEVEN_PACE);
    expect(reps.decoupling).not.toBeNull();
  });
});

describe('Selection at a glance', () => {
  it('Figures and zones of a range', () => {
    // 10 min at 140 bpm climbing 10 m, a 1 min stop, 10 min at 160 bpm descending 10 m; zones at 150 bpm.
    const run = syntheticRun(1260, (t) => (t < 600 ? { speed: PACE(300), heartRate: 140, altitude: 100 + t / 60 }
      : t < 660 ? { speed: 0, heartRate: 120, altitude: 110 }
        : { speed: PACE(240), heartRate: 160, altitude: 110 - (t - 660) / 60 }));
    const s = rangeStats(run, 0, 1260);
    expect(s.seconds).toBe(1260);
    expect(Math.abs(s.moving - 1200)).toBeLessThanOrEqual(20);
    expect(s.ascent!).toBeCloseTo(10, -1);
    expect(s.descent!).toBeCloseTo(10, -1);
    const shares = zoneShares(run, 'heartRate', 2, (v) => (v >= 150 ? 1 : 0), 0, 1260)!;
    expect(shares[0]).toBeCloseTo(0.5, 1);
    expect(shares[0] + shares[1]).toBeCloseTo(1);
    expect(zoneShares(run, 'power', 2, () => 0, 0, 1260)).toBeNull();
    expect(rangeStats(syntheticRun(60, () => ({ speed: PACE(300) })), 0, 60).ascent).toBeNull();
  });
});

describe('Metrics drawn of a run', () => {
  it('A run with none of the metrics chosen on another shows its usual ones, or its first', () => {
    const usual = ['speed', 'heartRate', 'cadence', 'groundContactTime'], filmed = ['video.cadence', null, null, null];
    const run = syntheticRun(60, () => ({ speed: 3, heartRate: 140 }));
    expect(slotsFor(run, filmed, usual)).toEqual(['speed', 'heartRate', null, null]);
    const mixed = ['video.cadence', 'heartRate', null, null];
    expect(slotsFor(run, mixed, usual)).toBe(mixed);
    expect(slotsFor(syntheticRun(60, () => ({ power: 250 })), filmed, usual)).toEqual(['power', null, null, null]);
    const none = syntheticRun(60, () => ({}));
    expect(slotsFor(none, filmed, usual)).toBe(filmed);
  });
});
