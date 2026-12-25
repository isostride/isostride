import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';
import { indexRow } from '@isostride/core/ingest';
import { KNOWN_METRICS, MAX_SAMPLE_COVER, VIDEO_SENSOR, isVideoMetric, type MetricsFile, type RunFile, type RunsIndex, type Samples } from '@isostride/core/kernel';
import { readVideo, sensorValues, videosInRuns, type RunVideo } from '@isostride/core/motion';
import { buildWindows } from '@isostride/core/prepare';

/**
 * What the videos of the runs measured, written into the runs' files as the metrics of one more sensor, "video" (requirement
 * "A video is a sensor of its run"): each value in the samples of the seconds its video shows, nothing in the others. Only
 * the files whose videos changed are written, their rows of the index and the folder's catalog of metrics with them. The ids
 * of those runs. `before`: called once, before the first of them is written.
 */
export async function applyVideos(folder: DataFolder, before?: () => Promise<void>): Promise<string[]> {
  const index = await readJson<RunsIndex>(folder, PATHS.runsIndex);
  if (!index) return [];
  const videos = await videosInRuns(folder, index.runs);
  const done: string[] = [];
  for (const [k, { videos: had, ...row }] of index.runs.entries()) {
    const wanted = videos.get(row.id);
    if (had === wanted?.mark) continue;
    const run = await readJson<RunFile>(folder, PATHS.runFile(row.id));
    if (!run) continue;
    if (!done.length) await before?.();
    const written = await withVideos(folder, run, wanted?.videos ?? []);
    await writeJson(folder, PATHS.runFile(row.id), written);
    index.runs[k] = { ...row, ...indexRow(written), ...(wanted && { videos: wanted.mark }) };
    done.push(row.id);
  }
  if (!done.length) return done;
  await writeJson(folder, PATHS.runsIndex, index);
  await writeCatalog(folder, index);
  return done;
}

/** A run with the values of these videos and of no others; of two at one second, the one analysed later. */
async function withVideos(folder: DataFolder, run: RunFile, videos: RunVideo[]): Promise<RunFile> {
  const others = <T>(of: Partial<Record<string, T>>) => Object.fromEntries(Object.entries(of).filter(([k]) => !isVideoMetric(k))) as Record<string, T>;
  const { t } = run.samples;
  const values: Samples['values'] = {};
  for (const v of videos) {
    const report = (await readVideo(folder, v.id))?.report;
    const at = report ? samplesOf(t, v) : [];
    if (!report || !at.length) continue;
    for (const [key, value] of Object.entries(sensorValues(report))) {
      const series = values[key] ??= t.map(() => null);
      for (const i of at) series[i] = value;
    }
  }
  const keys = Object.keys(values);
  const samples = { ...run.samples, values: { ...others(run.samples.values), ...values } };
  return {
    ...run, samples, windows: buildWindows(samples),
    metrics: [...run.metrics.filter((m) => !isVideoMetric(m.key)), ...keys.map((k) => KNOWN_METRICS[k])],
    sources: { ...others(run.sources), ...Object.fromEntries(keys.map((k) => [k, VIDEO_SENSOR])) },
  };
}

/** The samples a video shows; the nearest one where the watch wrote none meanwhile, unless it was paused. */
function samplesOf(t: number[], { at, seconds }: RunVideo): number[] {
  const within = t.flatMap((s, i) => (s >= at && s <= at + seconds ? [i] : []));
  if (within.length || !t.length) return within;
  const middle = at + seconds / 2;
  const nearest = t.reduce((best, s, i) => (Math.abs(s - middle) < Math.abs(t[best] - middle) ? i : best), 0);
  return Math.abs(t[nearest] - middle) <= MAX_SAMPLE_COVER ? [nearest] : [];
}

/** The sensor's metrics in the folder's catalog: those some run holds. */
async function writeCatalog(folder: DataFolder, index: RunsIndex): Promise<void> {
  const file = await readJson<MetricsFile>(folder, PATHS.metrics);
  if (!file) return;
  const held = [...new Set(index.runs.flatMap((r) => r.metrics))].filter(isVideoMetric);
  await writeJson(folder, PATHS.metrics, { ...file, metrics: [...file.metrics.filter((m) => !isVideoMetric(m.key)), ...held.map((k) => KNOWN_METRICS[k])] } satisfies MetricsFile);
}
