import type { DataFolder } from '@isostride/core/fs';
import { isLogZone, readSettings, withLatest, writeSettings, type Measurement, type PerformanceSettings, type SettingsFile } from '@isostride/core/settings';

/** The zones as they are written: the defaults are not saved as the runner's own. */
const ownZones = (s: SettingsFile) => (s.defaults ? {} : { zones: s.zones });

/** The Log's measurements changed as the file holds them now, the current values in step with the latest of them. */
export async function changeMeasurements(folder: DataFolder, change: (all: Measurement[]) => Measurement[]): Promise<SettingsFile> {
  const settings = await readSettings(folder);
  const measurements = change(settings.measurements ?? []);
  const synced = withLatest({ ...settings, measurements });
  await writeSettings(folder, { schemaVersion: 1, ...(settings.defaults ? {} : { zones: synced.zones }), performance: synced.performance, measurements });
  return readSettings(folder);
}

/**
 * The load model, the curve model, the sex and the time constants saved. The heart rates and the thresholds are the Log's
 * (changeMeasurements), and the thresholds of the checks their own (changeCheckThresholds): both stay as they are.
 */
export async function changeModel(folder: DataFolder, change: Partial<Pick<PerformanceSettings, 'load' | 'curve' | 'sex' | 'fitnessDays' | 'fatigueDays'>>): Promise<void> {
  const s = await readSettings(folder);
  await writeSettings(folder, { schemaVersion: 1, ...ownZones(s), performance: { ...s.performance, ...change, confirmed: true } });
}

/** The thresholds the models' checks judge by, as the runner set them: all of them, the others at their defaults. */
export async function changeCheckThresholds(folder: DataFolder, thresholds: Record<string, number>): Promise<void> {
  const s = await readSettings(folder);
  await writeSettings(folder, { schemaVersion: 1, ...ownZones(s), performance: { ...s.performance, thresholds } });
}

/**
 * The zones and the directions of the metrics saved. The zones of metrics not given stay as they were, those of the Log as
 * they are today (the defaults included, once the runner saves their own); with no zones given the defaults stay defaults
 * (the checks of the models took them for set).
 */
export async function changeZones(folder: DataFolder, zones: Record<string, number[]> | null, directions?: SettingsFile['directions']): Promise<SettingsFile> {
  const before = await readSettings(folder);
  const kept = Object.fromEntries(Object.entries(before.zones).filter(([k]) => !before.defaults || isLogZone(k)));
  const next = zones ? { ...kept, ...zones } : before.defaults ? undefined : before.zones;
  await writeSettings(folder, { schemaVersion: 1, ...(next ? { zones: next } : {}), performance: before.performance, ...(directions ? { directions } : {}) });
  return readSettings(folder);
}

/** The foot pods' correction of speed and distance switched; the runs are written again with the next refresh of the context. */
export async function changePodCorrection(folder: DataFolder, on: boolean): Promise<void> {
  const s = await readSettings(folder);
  await writeSettings(folder, { schemaVersion: 1, ...ownZones(s), performance: s.performance, podCorrection: on });
}
