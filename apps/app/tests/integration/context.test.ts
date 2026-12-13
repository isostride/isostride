import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeDayStates, contextFor, joinContext, measuredOn } from '@isostride/core/context';
import { readGear, writeGear, type Gear, readRunTags, writeRunTags } from '@isostride/core/gear';
import { PATHS, readJson } from '@isostride/core/fs';
import { importFolder } from '@isostride/core/pipeline';
import { type RunIndexRow, type RunsIndex } from '@isostride/core/kernel';
import { DEFAULT_PERFORMANCE, logLacking, writeSettings, type Measurement, type SettingsFile } from '@isostride/core/settings';
import { FILES, makeDataFolder } from '../support/fixtures';

const row = (startTime: string, id = startTime.slice(0, 10)): RunIndexRow => ({
  id, startTime, file: `fit/${id}.fit`, device: 'COROS PACE 4', distance: 10000, duration: 3000, avgSpeed: 3.33,
  avgHeartRate: 150, temperature: null, hasGps: true, laps: 1, metrics: ['speed', 'heartRate'], algorithmVersion: 1,
});
const shoesA: Gear = { id: 'a', name: 'Shoes A', type: 'shoes', from: '2026-08-03', to: '2026-10-31' };
const shoesB: Gear = { id: 'b', name: 'Shoes B', type: 'shoes', from: '2026-09-01', to: null };
const armBand: Gear = { id: 'hr', name: 'Arm band', type: 'hrSensor', from: '2026-10-15', to: null };
const noTags = { dictionary: { workoutTypes: [], techniqueCues: [] }, tags: {} };

describe('Gear register', () => {
  it('Register shoes', async () => {
    const folder = await makeDataFolder([]);
    expect(await readGear(folder)).toEqual([]);
    await writeGear(folder, [shoesA]);
    expect(await readGear(folder)).toEqual([shoesA]);
    await expect(fs.access(path.join(folder.root, PATHS.gear))).resolves.toBeUndefined();
  });

  it('Change gear date range', async () => {
    const folder = await makeDataFolder([]);
    await writeGear(folder, [armBand]);
    await writeGear(folder, (await readGear(folder)).map((g) => (g.id === 'hr' ? { ...g, from: '2026-10-12' } : g)));
    expect((await readGear(folder))[0].from).toBe('2026-10-12');
  });
});

describe('The Log joined to the runs', () => {
  it('The values the Log holds on a day, by kind', () => {
    // What a rule chooses runs by (so A and B can be compared by body weight): only the kinds entered, each as it held that day.
    const log: Measurement[] = [{ day: '2026-05-10', kind: 'weight', value: 72 }, { day: '2026-06-01', kind: 'weight', value: 70 }, { day: '2026-05-10', kind: 'maxHr', value: null }, { day: '2026-05-20', kind: 'restHr', value: 48 }];
    const s = (measurements: Measurement[]): SettingsFile => ({ schemaVersion: 1, zones: {}, performance: DEFAULT_PERFORMANCE, measurements });
    expect(measuredOn(s(log), '2026-05-20')).toEqual({ weight: 72, restHr: 48 });
    expect(measuredOn(s(log), '2026-06-01')).toEqual({ weight: 70, restHr: 48 });
    // Before the first entry, the first holds; a value left to the runs is no value; the settings' own values are no entries.
    expect(measuredOn(s(log), '2026-01-01')).toEqual({ weight: 72, restHr: 48 });
    expect(measuredOn(s([]), '2026-05-20')).toEqual({});
  });

  it('The values of the day of each run', async () => {
    // As the shoes of the day: the value that held on the run's day (the run of 9 Nov), by kind; a kind never entered is left out.
    const folder = await makeDataFolder([FILES.pace4]);
    await importFolder(folder);
    expect((await readJson<RunsIndex>(folder, PATHS.runsIndex))!.runs[0].measured).toBeUndefined();
    const rows = async () => (await readJson<RunsIndex>(folder, PATHS.runsIndex))!.runs;
    expect(await logLacking(folder, await rows())).toBe(false);
    await writeSettings(folder, { schemaVersion: 1, measurements: [{ day: '2026-11-01', kind: 'weight', value: 72 }, { day: '2026-11-10', kind: 'weight', value: 70 }, { day: '2026-11-09', kind: 'restHr', value: 48 }] });
    // An index written before the Log's values were joined: the app joins them again as it opens.
    expect(await logLacking(folder, await rows())).toBe(true);
    await joinContext(folder);
    expect((await rows())[0].measured).toEqual({ weight: 72, restHr: 48 });
    expect(await logLacking(folder, await rows())).toBe(false);
  });
});

describe('Run tags', () => {
  it('Tag a run', async () => {
    const folder = await makeDataFolder([FILES.pace4]);
    await importFolder(folder);
    const file = await readRunTags(folder);
    file.dictionary.techniqueCues.push('high cadence');
    file.tags['20261109-190552'] = { workoutType: 'tempo', techniqueCue: 'high cadence', note: 'windy' };
    await writeRunTags(folder, file);
    await joinContext(folder);
    const saved = JSON.parse(await fs.readFile(path.join(folder.root, PATHS.runTags), 'utf8'));
    expect(saved.tags['20261109-190552']).toEqual({ workoutType: 'tempo', techniqueCue: 'high cadence', note: 'windy' });
    const index = (await readJson<RunsIndex>(folder, PATHS.runsIndex))!;
    expect(index.runs[0]).toMatchObject({ workoutType: 'tempo', techniqueCue: 'high cadence', note: 'windy' });
  });
});
