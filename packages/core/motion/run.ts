/** The run of the folder a video was recorded in, and what the watch measured then (requirement "Video tied to its run"). */
import { PATHS, readJson, readRunFile, type DataFolder } from '@isostride/core/fs';
import type { RunFile, RunsIndex } from '@isostride/core/kernel';
import { videosInRuns } from './sensor';
import { listAnalyses, type MotionPlace, type Summary } from './store';

/** What the watch says of the moment of the video, averaged; null for a metric it did not measure. */
export interface Moment { runId: string; title: string | null; startTime: string; distance: number; at: number | null; cadence: number | null; contactMs: number | null }

/** Seconds before and after the video taken along: the clocks of a phone and a watch differ by a few, and a watch smooths its values. */
const AROUND = 10;
const DAY = 86_400_000;   // ms; no run is longer

/** The run going on when the video was recorded, its pauses included; null: none, or the video does not say when. `from`: where in the video the analysed part starts, seconds. */
export async function runOfVideo(folder: DataFolder, recordedAt: string | null, seconds: number, from = 0): Promise<Moment | null> {
  if (!recordedAt) return null;
  const at = Date.parse(recordedAt) + from * 1000;
  // Not the last one only: a watch started a second time by mistake lies within the run
  for (const r of await runsOf(folder)) {
    const since = at - Date.parse(r.startTime);
    if (since < 0) continue;
    if (since > DAY) break;
    const run = await momentOf(folder, r.id, recordedAt, seconds, from);
    if (run?.at != null) return run;
  }
  return null;
}

/** The videos of a run, the one recorded last first: tied to it by hand, or those whose values it holds (videosInRuns). */
export async function videosOfRun(place: MotionPlace, runId: string): Promise<Summary[]> {
  const [all, held] = await Promise.all([listAnalyses(place), runsOf(place.folder).then(rows => videosInRuns(place.folder, rows))]);
  const within = new Set(held.get(runId)?.videos.map(v => v.id));
  return all.filter(a => !a.damaged && (a.runId === runId || within.has(a.id)));
}

/** The runs of the folder, the newest first. */
export async function runsOf(folder: DataFolder) {
  return [...((await readJson<RunsIndex>(folder, PATHS.runsIndex))?.runs ?? [])].sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
}

/** A run and what its watch measured while the video was recorded; `at`, seconds from its start, is null where the video is not from within it. */
export async function momentOf(folder: DataFolder, runId: string, recordedAt: string | null, seconds: number, from = 0): Promise<Moment | null> {
  const row = (await runsOf(folder)).find(r => r.id === runId);
  const file = row && await readRunFile(folder, runId);
  if (!file) return null;
  const since = recordedAt ? (Date.parse(recordedAt) - Date.parse(row.startTime)) / 1000 + from : -1;
  const length = Math.max(file.elapsed, row.duration), at = since >= 0 && since <= length ? since : null;
  const mean = (key: string) => at === null ? null : meanBetween(file, key, at - AROUND, at + seconds + AROUND);
  return { runId, title: row.title ?? null, startTime: row.startTime, distance: row.distance, at, cadence: mean('cadence'), contactMs: mean('groundContactTime') };
}

function meanBetween({ samples: { t, values } }: RunFile, key: string, from: number, to: number): number | null {
  // A watch writes 0 where the runner stands
  const found = (values[key] ?? []).filter((v, i): v is number => v != null && v > 0 && t[i] != null && t[i]! >= from && t[i]! <= to);
  return found.length ? found.reduce((a, b) => a + b, 0) / found.length : null;
}
