/**
 * A video of a run as one of its sensors, named "video" (requirement "A video is a sensor of its run"): what it measured,
 * under the keys of its metrics (core/kernel/metrics), and the run and second it belongs to. core/pipeline/video writes it
 * into the samples of the run, and from there on every screen takes it for what it is: a metric like the others.
 */
import { PATHS, readJson, readRunFile, type DataFolder } from '@isostride/core/fs';
import { VIDEO_SENSOR, type IndexedRun } from '@isostride/core/kernel';
import type { Report } from './analyse';
import { hiddenBySlowMotion, scoreOf } from './evaluator';
import { POSSIBLE_CADENCE, type RunMetrics } from './gait';
import type { Analysis, Summary } from './store';

/** What no run looks like: then the steps were not followed, and the score means nothing. */
export const impossible = {
  cadence: (spm: number | null) => spm !== null && (spm < POSSIBLE_CADENCE[0] || spm > POSSIBLE_CADENCE[1]),
  bounce: (cm: number | null) => cm !== null && cm > 20,
  /** As in a video that lies on its side. */
  lean: (degrees: number | null) => degrees !== null && Math.abs(degrees) > 45,
  ahead: (cm: number | null) => cm !== null && Math.abs(cm) > 70,   // the leg is some 85 cm long
};
/** Analyses made by an older version lack what is measured since. */
export type KeptRun = Pick<RunMetrics, 'cadence_spm'> & Partial<RunMetrics>;
/** Without two landings there is no step to judge; what is left would still give a score. In slow motion there are steps, only no cadence. */
export const noSteps = (run: KeptRun) => run.cadence_spm === null && !hiddenBySlowMotion(run);
export const notARun = (run: Pick<RunMetrics, 'cadence_spm' | 'vertical_oscillation_cm' | 'avg_trunk_lean' | 'avg_overstride_cm'>) =>
  impossible.cadence(run.cadence_spm) || impossible.bounce(run.vertical_oscillation_cm) || impossible.lean(run.avg_trunk_lean) || impossible.ahead(run.avg_overstride_cm);

/** Raised when the values below, or a segment's of them (core/detection), are taken in another way: the runs' files are then written again, and their segments found anew. */
const SENSOR_VERSION = 2;

/** What the sensor measured, by the key of the metric, in its unit. Nothing of a video whose steps were not followed. */
export function sensorValues({ run, evaluation }: Pick<Report, 'run' | 'evaluation'>): Record<string, number> {
  if (noSteps(run) || notARun(run)) return {};
  const cm = run.vertical_oscillation_cm;
  const measured: Record<string, number | null | undefined> = {
    cadence: run.cadence_unreliable ? null : run.cadence_spm,
    groundContactTime: run.avg_ground_contact_ms,
    flightTime: run.avg_flight_time_ms,
    verticalOscillation: cm == null ? null : Math.round(cm * 100) / 10,   // mm, as the watch has it
    trunkLean: run.avg_trunk_lean,
    footAhead: run.avg_overstride_cm,
    shinAngle: run.avg_tibia_angle,
    kneeAtLanding: run.avg_landing_knee_angle,
    kneeBend: run.knee_flexion_range,
    pelvisBraking: run.pelvis_braking,
    // A score of a part of the technique only does not compare with one of all of it
    score: run.camera_view === 'side' && !hiddenBySlowMotion(run) ? scoreOf(evaluation) : null,
  };
  return Object.fromEntries(Object.entries(measured).flatMap(([k, v]) => typeof v === 'number' && Number.isFinite(v) ? [[`${VIDEO_SENSOR}.${k}`, v]] : []));
}

/** The part of a video that was analysed, in its run. */
export interface RunVideo { id: string; /** seconds from the start of the run */ at: number; seconds: number }
export interface RunVideos { /** what row.videos is once they are in the file of the run */ mark: string; videos: RunVideo[] }

const DAY = 86_400;   // s; no run is longer

/** A file cut off while it was written is as good as missing. */
async function readKept<T>(folder: DataFolder, path: string): Promise<T | null> {
  try { return await readJson<T>(folder, path); } catch (e) { if (e instanceof SyntaxError) return null; throw e; }
}
export const readVideo = (folder: DataFolder, id: string) => readKept<Analysis>(folder, `${PATHS.motion}/${id}/analysis.json`);

/**
 * The videos of each run, by its id, the oldest first: tied to it by hand, or recorded while it went on. Only those that say
 * at what second of it they were recorded: one with a day alone, or from outside its run, has no place among the samples.
 */
export async function videosInRuns(folder: DataFolder, rows: readonly IndexedRun[]): Promise<Map<string, RunVideos>> {
  const found = new Map<string, RunVideos>();
  const dirs = (await folder.list(PATHS.motion)).filter(e => e.kind === 'directory');
  if (!dirs.length) return found;
  const summaries = (await Promise.all(dirs.map(d => readKept<Summary>(folder, `${PATHS.motion}/${d.name}/summary.json`))))
    .filter(s => s !== null);
  // One whose results were being written when that was cut off: the analysis tells them
  for (const s of summaries.filter(x => x.unsettled)) {
    const told = await readVideo(folder, s.id);
    if (told?.report) Object.assign(s, { from: told.options.from, seconds: told.report.run.analysis_duration_s });
  }
  summaries.sort((a, b) => a.createdAt - b.createdAt);
  const newest = [...rows].sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
  const lengths = new Map<string, number>();
  const lengthOf = async (r: IndexedRun) => {
    if (!lengths.has(r.id)) lengths.set(r.id, Math.max(r.elapsed ?? (await readRunFile(folder, r.id))?.elapsed ?? 0, r.duration));
    return lengths.get(r.id)!;
  };
  for (const s of summaries) {
    if (!s.recordedAt || s.runId === null) continue;
    const from = s.from ?? (await readVideo(folder, s.id))?.options.from ?? 0;
    const start = Date.parse(s.recordedAt) / 1000 + from;
    // A run chosen by hand may have been taken out of the folder since: then by the time, as the page of the analysis does
    const tied = s.runId === undefined ? [] : newest.filter(r => r.id === s.runId);
    for (const r of tied.length ? tied : newest) {
      const at = start - Date.parse(r.startTime) / 1000;
      if (!(at >= 0)) continue;
      if (at > DAY) break;
      if (at > await lengthOf(r)) continue;
      const of = found.get(r.id) ?? { mark: `v${SENSOR_VERSION}`, videos: [] };
      of.mark += ` ${s.id}@${Math.round(at * 10) / 10}+${s.seconds}/${s.measuredAt ?? 0}`;
      of.videos.push({ id: s.id, at, seconds: s.seconds });
      found.set(r.id, of);
      break;
    }
  }
  return found;
}

/** Whether some run's file holds other videos than it should: an analysis made, tied, given another time or deleted since. */
export const videosLacking = async (folder: DataFolder, rows: readonly IndexedRun[]): Promise<boolean> => {
  const videos = await videosInRuns(folder, rows);
  return rows.some(r => r.videos !== videos.get(r.id)?.mark);
};
