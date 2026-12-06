import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runLoads, type LoadSummary } from '@/lib/load';
import {
  DEFAULT_PERFORMANCE, addDays, measurementsAfterSave, resolveRule, zoneDefNow, readSettings, valuesAtOf, valuesOn, withLatest, withMeasurement, withoutMeasurement, writeSettings,
  type Measurement, type PerformanceSettings, type RunnerValues, type SettingsFile,
} from '@/lib/settings';
import { NodeFolder } from '../support/nodeFolder';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'measurements-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const perf = (p: Partial<PerformanceSettings>): PerformanceSettings => ({ ...DEFAULT_PERFORMANCE, ...p });
const HR = [120, 140, 160, 175];
/** Settings with the resting heart rate 60, the maximum 185 and these zones now. */
const settings = (p: Partial<PerformanceSettings> = {}, measurements: Measurement[] = [], zones: Record<string, number[]> = { heartRate: HR }): SettingsFile =>
  withLatest({ schemaVersion: 1, zones, performance: perf({ restHr: 60, maxHr: 185, confirmed: true, ...p }), ...(measurements.length ? { measurements } : {}) });
const values = (v: Partial<RunnerValues> = {}): RunnerValues => ({ restHr: 60, maxHr: 185, thresholdPace: null, thresholdPower: null, lthr: null, aerobicHr: null, vo2max: null, weight: null, zones: { heartRate: HR }, ...v });
const steady = (minutes: number, hr: number): LoadSummary => ({
  duration: minutes * 60, hrFrom: hr, hr: [minutes * 60], hrPeak: hr, normSpeed: null, normPower: null, bests: [], moving: minutes * 60, avgHr: hr, ef: null, decoupling: null,
});

/**
 * The runner's values as a log of measurements and changes (the runner's "jak zmienie dzisiaj to wszystko
 * sie zmieni historycznie?", "kalendarz ... z zaznaczonymi pomiarami/zmianami ... kazdy mozna usunac,
 * dodac"): each entry sets one value from its day, and a run is computed by the values of its day.
 */
describe('Values of the runner by measurement', () => {
  it('A value holds from its entry until the next; before the first, the first', () => {
    const ms: Measurement[] = [
      { day: '2026-01-10', kind: 'restHr', value: 58 },
      { day: '2026-06-01', kind: 'restHr', value: 52 },
      { day: '2026-03-01', kind: 'zones', metric: 'heartRate', value: [118, 138, 158, 173] },
      { day: '2026-04-01', kind: 'thresholdPace', value: 270 },
    ];
    const s = settings({}, ms);
    // The current values are the latest entries'; a value with none, the settings' own.
    expect(s.performance).toMatchObject({ restHr: 52, maxHr: 185, thresholdPace: 270 });
    expect(s.zones.heartRate).toEqual([118, 138, 158, 173]);
    expect(valuesOn(s, '2025-12-01')).toEqual({ restHr: 58, maxHr: 185, thresholdPace: 270, thresholdPower: null, lthr: null, aerobicHr: null, vo2max: null, weight: null, zones: { heartRate: [118, 138, 158, 173] } });
    expect(valuesOn(s, '2026-05-31').restHr).toBe(58);
    expect(valuesOn(s, '2026-06-01').restHr).toBe(52);
    expect(valuesOn(s, '2026-02-28').zones.heartRate).toEqual([118, 138, 158, 173]);
    // By the local day of a run's start.
    expect(valuesAtOf(s)(`${addDays('2026-06-01', -1)}T23:30:00`).restHr).toBe(58);
    // No entries: the settings' values on every day.
    expect(valuesOn(settings(), '2020-01-01')).toEqual(values());
  });

  it('Entries added, replaced on their day, removed', () => {
    const a: Measurement = { day: '2026-01-10', kind: 'restHr', value: 58 };
    let ms = withMeasurement([], a);
    ms = withMeasurement(ms, { day: '2026-01-05', kind: 'maxHr', value: 190, note: 'test' });
    expect(ms.map((m) => m.day)).toEqual(['2026-01-05', '2026-01-10']);
    // One value on one day: the later replaces it; zones of two metrics on one day are two entries.
    ms = withMeasurement(ms, { ...a, value: 57 });
    expect(ms).toHaveLength(2);
    expect(ms[1].value).toBe(57);
    ms = withMeasurement(ms, { day: '2026-01-10', kind: 'zones', metric: 'heartRate', value: HR });
    ms = withMeasurement(ms, { day: '2026-01-10', kind: 'zones', metric: 'speed', value: [330, 300] });
    expect(ms).toHaveLength(4);
    expect(withoutMeasurement(ms, a)).toHaveLength(3);
  });

  it('A value changed in Settings: an entry on the day it applies from', () => {
    // The first change of a value: what it was holds from the first run, the new value from its day.
    const first = measurementsAfterSave(settings(), values({ restHr: 55 }), '2026-12-01', '2025-03-02');
    expect(first).toEqual([{ day: '2025-03-02', kind: 'restHr', value: 60 }, { day: '2026-12-01', kind: 'restHr', value: 55 }]);
    // The defaults, never the runner's (a model never saved, zones never saved): no entry, the new value holds on every day;
    // zones as shares of a measurement, which the settings cannot hold, an entry from the first run.
    expect(measurementsAfterSave(settings({ confirmed: false }), values({ restHr: 55 }), '2026-12-01', '2025-03-02')).toEqual([]);
    expect(measurementsAfterSave({ ...settings(), defaults: true }, { zones: { heartRate: [] } }, '2026-12-01', '2025-03-02')).toEqual([]);
    expect(measurementsAfterSave({ ...settings(), defaults: true }, { zones: { heartRate: { of: 'maxHr', shares: [60, 70] } } }, '2026-12-01', '2025-03-02')).toEqual([{ day: '2025-03-02', kind: 'zones', metric: 'heartRate', value: { of: 'maxHr', shares: [60, 70] } }]);
    // No run before the day: nothing to keep.
    expect(measurementsAfterSave(settings(), values({ restHr: 55 }), '2026-12-01', null)).toEqual([{ day: '2026-12-01', kind: 'restHr', value: 55 }]);
    // A value with entries: one more. Values that did not change: none.
    const s = settings({}, first);
    expect(measurementsAfterSave(s, values({ restHr: 53 }), '2027-01-10', '2025-03-02').map((m) => m.value)).toEqual([60, 55, 53]);
    expect(measurementsAfterSave(s, values({ restHr: 55 }), '2027-01-10', '2025-03-02')).toEqual(first);
    // Zones of a metric changed: their entries; the maximum left to the runs: an entry of null.
    const z = measurementsAfterSave(settings(), values({ maxHr: null, zones: { heartRate: [121, 141, 161, 176] } }), '2026-12-01', '2025-03-02');
    expect(z.filter((m) => m.day === '2026-12-01')).toEqual([{ day: '2026-12-01', kind: 'maxHr', value: null }, { day: '2026-12-01', kind: 'zones', metric: 'heartRate', value: [121, 141, 161, 176] }]);
    // Every run: the value's entries dropped, the settings' value then holds throughout.
    expect(measurementsAfterSave(s, values({ restHr: 50 }), 'start', '2025-03-02')).toEqual([]);
    // A day before a later entry: that one stays current.
    const back = settings({}, measurementsAfterSave(s, values({ restHr: 57 }), '2026-06-01', '2025-03-02'));
    expect(back.performance.restHr).toBe(55);
    expect(valuesOn(back, '2026-07-01').restHr).toBe(57);
  });

  it('Zones as shares of a measurement follow it day by day', () => {
    // The heart rate zones at 60/70/80/90 % of the maximum, the maximum measured anew in June ("polacz strefy metryk z pomiarami").
    const s = settings({}, [
      { day: '2026-01-01', kind: 'maxHr', value: 180 },
      { day: '2026-06-01', kind: 'maxHr', value: 190 },
      { day: '2026-01-01', kind: 'zones', metric: 'heartRate', value: { of: 'maxHr', shares: [60, 70, 80, 90] } },
      { day: '2026-03-01', kind: 'zones', metric: 'speed', value: { of: 'thresholdPace', shares: [129, 114, 106, 99] } },
      { day: '2026-03-01', kind: 'thresholdPace', value: 270 },
    ]);
    expect(valuesOn(s, '2026-02-01').zones.heartRate).toEqual([108, 126, 144, 162]);
    expect(valuesOn(s, '2026-06-01').zones.heartRate).toEqual([114, 133, 152, 171]);
    // The current zones those of today's measurements; pace zones the slowest first, as Friel's from the threshold pace.
    expect(s.zones.heartRate).toEqual([114, 133, 152, 171]);
    expect(s.zones.speed).toEqual([348, 308, 286, 267]);
    expect(zoneDefNow(s, 'heartRate')).toEqual({ of: 'maxHr', shares: [60, 70, 80, 90] });
    // Of the heart rate reserve (Karvonen): the resting heart rate and 60 % of the reserve above it.
    expect(resolveRule({ of: 'hrReserve', shares: [60, 80] }, { restHr: 50, maxHr: 190, thresholdPace: null, thresholdPower: null })).toEqual([134, 162]);
    expect(resolveRule({ of: 'thresholdPower', shares: [80, 100] }, { restHr: 50, maxHr: 190, thresholdPace: null, thresholdPower: 300 })).toEqual([240, 300]);
    // Without the measurement: none from the rule, the zones as they are now on that day.
    expect(resolveRule({ of: 'thresholdPower', shares: [80] }, { restHr: 50, maxHr: 190, thresholdPace: null, thresholdPower: null })).toBeNull();
    // A rule saved for every run: one entry on the first run's day (the settings hold only boundaries).
    const rule = { of: 'maxHr' as const, shares: [60, 70, 80, 90] };
    expect(measurementsAfterSave(settings(), { zones: { heartRate: rule } }, 'start', '2025-03-02')).toEqual([{ day: '2025-03-02', kind: 'zones', metric: 'heartRate', value: rule }]);
    // The same rule again: no change; the resting heart rate alone saved: the zones' entries untouched.
    expect(measurementsAfterSave(s, { zones: { heartRate: rule } }, '2026-12-01', '2025-03-02')).toHaveLength(5);
    expect(measurementsAfterSave(s, { restHr: 55 }, '2026-12-01', '2025-03-02').filter((m) => m.kind === 'zones')).toEqual(s.measurements!.filter((m) => m.kind === 'zones'));
  });

  it('The log kept in settings.json; entries that do not read are left out', async () => {
    const folder = new NodeFolder(path.join(dir, 'f'));
    const ms: Measurement[] = [
      { day: '2026-01-10', kind: 'restHr', value: 58, note: 'morning' },
      { day: '2026-03-01', kind: 'zones', metric: 'heartRate', value: [175, 118, 158, 138] },
    ];
    await writeSettings(folder, { schemaVersion: 1, zones: { heartRate: HR }, performance: perf({ restHr: 60, confirmed: true }), measurements: ms });
    const read = await readSettings(folder);
    expect(read.measurements).toEqual([ms[0], { ...ms[1], value: [118, 138, 158, 175] }]);
    expect(read.performance.restHr).toBe(58);
    // Kept through a save that does not name them; gone when cleared.
    await writeSettings(folder, { schemaVersion: 1, zones: read.zones, performance: { ...read.performance, thresholds: { lengths: 2 } } });
    expect((await readSettings(folder)).measurements).toHaveLength(2);
    await writeSettings(folder, { schemaVersion: 1, zones: read.zones, performance: read.performance, measurements: [] });
    expect((await readSettings(folder)).measurements).toBeUndefined();
    // A day that is none, a kind unknown, a value outside its range, zones without a metric: left out.
    const bad = new NodeFolder(path.join(dir, 'bad'));
    await writeSettings(bad, { schemaVersion: 1, zones: { heartRate: HR }, performance: perf({}), measurements: [
      { day: '2026-13', kind: 'restHr', value: 50 }, { day: '2026-01-01', kind: 'height' as never, value: 180 }, { day: '2026-01-01', kind: 'vo2max', value: null }, { day: '2026-01-01', kind: 'weight', value: 400 }, { day: '2026-01-01', kind: 'restHr', value: 500 },
      { day: '2026-01-01', kind: 'restHr', value: null }, { day: '2026-01-01', kind: 'zones', value: HR }, ms[0],
      { day: '2026-01-02', kind: 'zones', metric: 'cadence', value: { of: 'maxHr', shares: [60] } }, { day: '2026-01-02', kind: 'zones', metric: 'heartRate', value: { of: 'maxHr', shares: [] } },
    ] });
    expect((await readSettings(bad)).measurements).toEqual([ms[0]]);
  });

  it('VO2max, the threshold heart rates and the weight measured; heart rate zones as shares of the LTHR', () => {
    const s = settings({}, [
      { day: '2026-03-01', kind: 'vo2max', value: 54.5 },
      { day: '2026-03-01', kind: 'lthr', value: 170 },
      { day: '2026-03-01', kind: 'aerobicHr', value: 150 },
      { day: '2026-05-01', kind: 'weight', value: 70.8 },
      { day: '2026-03-01', kind: 'zones', metric: 'heartRate', value: { of: 'lthr', shares: [85, 90, 95, 100] } },
      { day: '2026-06-01', kind: 'lthr', value: 174 },
    ]);
    // Before the first, the first holds; none measured is null, never a guess.
    expect(valuesOn(s, '2026-01-01')).toMatchObject({ vo2max: 54.5, lthr: 170, aerobicHr: 150, weight: 70.8 });
    expect(valuesOn(settings(), '2026-01-01')).toMatchObject({ vo2max: null, lthr: null, aerobicHr: null, weight: null });
    // Friel's zones follow the LTHR of each day; the settings' zones are those of the latest.
    expect(valuesOn(s, '2026-04-01').zones.heartRate).toEqual([145, 153, 162, 170]);
    expect(valuesOn(s, '2026-07-01').zones.heartRate).toEqual([148, 157, 165, 174]);
    expect(s.zones.heartRate).toEqual([148, 157, 165, 174]);
    // Not the models' values: the performance settings keep theirs.
    expect(s.performance).toMatchObject({ restHr: 60, maxHr: 185 });
  });

  it('A run computed by the values of its day', () => {
    // Two runs alike, a month apart; the resting heart rate 70 until December, 60 from it.
    const rows = [{ id: 'a', startTime: '2026-11-15T07:00:00Z', duration: 1800 }, { id: 'b', startTime: '2026-12-15T07:00:00Z', duration: 1800 }];
    const sums = { a: steady(30, 140), b: steady(30, 140) };
    const s = settings({ maxHr: 180 }, [{ day: '2026-01-01', kind: 'restHr', value: 70 }, { day: '2026-12-01', kind: 'restHr', value: 60 }]);
    const same = runLoads(rows, sums, s.performance, s.zones.heartRate);
    expect(same.a.load).toBe(same.b.load);
    const byDay = runLoads(rows, sums, s.performance, s.zones.heartRate, valuesAtOf(s));
    expect(byDay.b.load).toBe(same.b.load);
    // The earlier run at a lower share of its reserve ((140 − 70) / 110 against (140 − 60) / 120): a lower load.
    expect(byDay.a.load).toBeLessThan(byDay.b.load);
    // Edwards: the zones of the run's day.
    const e = settings({ load: 'trimpEdwards' }, [{ day: '2026-01-01', kind: 'zones', metric: 'heartRate', value: [120, 139, 160, 175] }, { day: '2026-12-01', kind: 'zones', metric: 'heartRate', value: [120, 141, 160, 175] }]);
    const edwards = runLoads(rows, sums, e.performance, e.zones.heartRate, valuesAtOf(e));
    expect(edwards.a.load).toBe(90);
    expect(edwards.b.load).toBe(60);
    // rTSS: the threshold pace of the run's day.
    const r = settings({ load: 'rtss' }, [{ day: '2026-01-01', kind: 'thresholdPace', value: 300 }, { day: '2026-12-01', kind: 'thresholdPace', value: 240 }]);
    const paced = runLoads(rows, { a: { ...sums.a, normSpeed: 1000 / 300 }, b: { ...sums.b, normSpeed: 1000 / 240 } }, r.performance, [], valuesAtOf(r));
    expect(paced.a.load).toBe(50);
    expect(paced.b.load).toBe(50);
  });
});
