import { PATHS, readJson, writeJson, type DataFolder, readRunFile } from '@/lib/fs';
import { type RunFile, type RunIndexRow, type RunsIndex, ALGORITHM_VERSION, type RunContext } from '@/lib/kernel';
import { LOAD_SUMMARY_VERSION, formSeries, runLoads, summariesCurrent, summarizeLoad, type LoadSummary, type RunLoad } from '@/lib/load';
import { MEASURED_KINDS, readSettings, valuesAtOf, valuesOn, type SettingsFile } from '@/lib/settings';
import { computeDayStates, type DayState } from './dayState';
import { dayOf, footPodOf, gearOn, readGear, type Gear, readRunTags, type RunTagsFile } from '@/lib/gear';


export function contextFor(row: RunIndexRow, gear: Gear[], tags: RunTagsFile, days: Record<string, DayState>, loads: Record<string, RunLoad> = {}, log?: SettingsFile): RunContext {
  const day = dayOf(row.startTime);
  // The Log's values of the day, as the shoes of the day: a rule chooses its runs by them (lib/blocks/rule).
  const measured = log ? measuredOn(log, day) : {};
  const tag = tags.tags[row.id] ?? {};
  const override = tag.shoesOverride ? gear.find((g) => g.id === tag.shoesOverride && g.type === 'shoes') ?? null : null;
  const shoes = override ?? gearOn(gear, 'shoes', day);
  const sensor = gearOn(gear, 'hrSensor', day);
  const { pod } = footPodOf(gear, tag.footPodOverride, day);
  const ds = days[day];
  return {
    shoesId: shoes?.id ?? null,
    shoes: shoes?.name ?? null,
    shoesOverridden: override !== null,
    hrSensorId: sensor?.id ?? null,
    heartRateSource: sensor ? sensor.name : `wrist (${row.device})`,
    ...(pod ? { footPodId: pod.id, footPod: pod.name } : {}),
    title: tag.title ?? null,
    workoutType: tag.workoutType ?? null,
    techniqueCue: tag.techniqueCue ?? null,
    ...(tag.extra && Object.keys(tag.extra).length ? { tags: { ...tag.extra } } : {}),
    note: tag.note ?? null,
    load3: ds?.load3 ?? 0,
    load7: ds?.load7 ?? 0,
    load: loads[row.id]?.load ?? null,
    ...(loads[row.id]?.estimated ? { loadEstimated: true } : {}),
    form: ds?.form ?? 0,
    ...(Object.keys(measured).length ? { measured } : {}),
  };
}

/** The file of the runs' load summaries (ADR "Load and form models"). */
export interface LoadSummariesFile {
  algorithmVersion: number;
  version: number;
  runs: Record<string, LoadSummary>;
}

/**
 * The load summary of every run of the index: those kept, and those missing summarised from their
 * run files (the first time, every run); summaries of runs no longer there are dropped.
 */
export async function loadSummaries(folder: DataFolder, rows: RunIndexRow[]): Promise<Record<string, LoadSummary>> {
  const file = await readJson<LoadSummariesFile>(folder, PATHS.loadSummaries);
  const current = summariesCurrent(file);
  const kept = current && file ? file.runs : {};
  const runs: Record<string, LoadSummary> = {};
  let changed = !current;
  for (const r of rows) {
    if (kept[r.id]) { runs[r.id] = kept[r.id]; continue; }
    const run = await readRunFile(folder, r.id);
    if (run) { runs[r.id] = summarizeLoad(run); changed = true; }
  }
  if (Object.keys(kept).some((id) => !runs[id])) changed = true;
  if (changed) await writeJson(folder, PATHS.loadSummaries, { algorithmVersion: ALGORITHM_VERSION, version: LOAD_SUMMARY_VERSION, runs });
  return runs;
}

/**
 * The values the Log holds on a day, by kind: of the kinds with an entry, the value that held then
 * (the runner's "czy moge porownac a i b w zaleznosci od wagi": a rule chooses its runs by them, so
 * they are joined to each run as its day's context). A kind never entered is left out, as is one
 * whose entry leaves the value to the runs.
 */
export function measuredOn(s: SettingsFile, day: string): Record<string, number> {
  const entered = new Set((s.measurements ?? []).map((m) => m.kind));
  const held = valuesOn(s, day);
  return Object.fromEntries(MEASURED_KINDS.filter((k) => entered.has(k) && typeof held[k] === 'number').map((k) => [k, held[k] as number]));
}

/**
 * Data flow step 3: joins gear (by date, or a run's shoe override), run tags and
 * day state to the runs, and writes them into runs-index.json and day-state.json.
 * The day state holds the load of the days before and the form, by the load model of Settings.
 * Runs after every import and after every change to gear, tags or the load model.
 */
export async function joinContext(folder: DataFolder): Promise<RunsIndex | null> {
  const index = await readJson<RunsIndex>(folder, PATHS.runsIndex);
  if (!index) return null;
  const [gear, tags, settings] = await Promise.all([readGear(folder), readRunTags(folder), readSettings(folder)]);
  const summaries = await loadSummaries(folder, index.runs);
  // Each run by the values that applied on its day (lib/settings/measurements).
  const loads = runLoads(index.runs, summaries, settings.performance, settings.zones.heartRate ?? [], valuesAtOf(settings));
  const withLoad = index.runs.map((r) => ({ startTime: r.startTime, duration: r.duration, load: loads[r.id]?.load ?? null }));
  const forms = Object.fromEntries(formSeries(withLoad.map((r) => ({ startTime: r.startTime, load: r.load ?? r.duration / 60 })), settings.performance).map((d) => [d.date, Math.round(d.form)]));
  const days = computeDayStates(withLoad, [], forms);
  // The context's fields written only when they hold something go first: a foot pod or tags taken off a run were kept.
  index.runs = index.runs.map(({ footPodId: _pod, footPod: _name, tags: _tags, measured: _measured, loadEstimated: _estimated, ...r }) => ({ ...r, ...contextFor(r, gear, tags, days, loads, settings) }));
  await writeJson(folder, PATHS.runsIndex, index);
  await writeJson(folder, PATHS.dayState, { algorithmVersion: ALGORITHM_VERSION, days });
  return index;
}
