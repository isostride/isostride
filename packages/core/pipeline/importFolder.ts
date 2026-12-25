import { readDefinitions } from '@isostride/core/blocks';
import { joinContext } from '@isostride/core/context';
import { changedFields, needsDetection, rejoinInstances, runBlocks } from '@isostride/core/detection';
import { PATHS, markRunsNew, readJson, readManifest, writeManifest, type DataFolder } from '@isostride/core/fs';
import type { IndexedRun, RunsIndex } from '@isostride/core/kernel';
import { bumpStamp } from './cache';
import { importRuns, type ImportOptions, type ImportReport } from '@isostride/core/ingest';
import { applyFootPods } from './footpod';
import { applyVideos } from './video';

/**
 * The whole import (spec data flow steps 1–5): new FIT files become runs, then the
 * context is joined onto runs-index.json and the blocks are detected again.
 */
export async function importFolder(folder: DataFolder, opts: ImportOptions = {}): Promise<ImportReport> {
  const before = (await readJson<RunsIndex>(folder, PATHS.runsIndex))?.runs.length ?? 0;
  const report = await importRuns(folder, opts);
  // The runs added to a folder that held runs before are new to the runner (requirement "New runs
  // marked new"); at the first import every run would be.
  if (before > 0) await markRunsNew(folder, addedRuns(report));
  // Nothing added to a folder imported before (duplicates, files that could not be read): what is
  // derived from its runs stands as it is, nothing to compute again.
  // Unless an import before this one was cut off before it joined its runs: that is finished now.
  const pending = (await readManifest(folder))?.joined === false;
  if (report.imported === 0 && before > 0 && !pending) return report;
  // Each new run's speed and distance as its foot pod says (and the runs judged by the model of the pod's runs).
  await applyFootPods(folder);
  await applyVideos(folder);
  await joinContext(folder);
  await runBlocks(folder);
  // New runs: what was computed from the runs before is out of date.
  if (report.imported > 0 || pending) await bumpStamp(folder);
  const manifest = await readManifest(folder);
  if (manifest && manifest.joined === false) await writeManifest(folder, { ...manifest, joined: true });
  return report;
}

/** The ids of the runs an import added. */
export const addedRuns = (report: ImportReport): string[] => report.outcomes.flatMap((o) => (o.status === 'imported' && o.runId ? [o.runId] : []));

/**
 * After gear, tags or the load model change: the context again, then the blocks: detected again
 * only when the change touches what detection reads (a workout type, a field a kept rule filters
 * by); otherwise the new context is written into the instances kept, with no run file read.
 */
export async function refreshContext(folder: DataFolder): Promise<'detected' | 'rejoined'> {
  const before = (await readJson<RunsIndex>(folder, PATHS.runsIndex))?.runs ?? [];
  // A foot pod added, its factor changed, a run set to another, the correction switched: those runs' files again.
  const rewritten = [...await applyFootPods(folder), ...await applyVideos(folder)];
  const after = (await joinContext(folder))?.runs ?? [];
  const detect = rewritten.length > 0 || needsDetection(await readDefinitions(folder), changedFields(before, after));
  if (detect) await runBlocks(folder); else await rejoinInstances(folder);
  // The results kept (derived/cache) read the runs' context but not their notes: a note changed alone
  // leaves them standing (a fix from a review of repeated computation).
  if (rewritten.length || contextChanged(before, after)) await bumpStamp(folder);
  return detect ? 'detected' : 'rejoined'; // i18n-ignore: what was done, for the code
}

/**
 * After a video was analysed, tied to another run, given another time or deleted: its values in the runs' files, and the
 * segments of those runs again. The ids of the runs written; none: nothing changed, and nothing else was touched.
 */
export async function refreshVideos(folder: DataFolder): Promise<string[]> {
  const joined = async (is: boolean) => { const m = await readManifest(folder); if (m) await writeManifest(folder, { ...m, joined: is }); };
  // Cut off before the segments follow (the tab closed right after an analysis): the next import finishes it
  const written = await applyVideos(folder, () => joined(false));
  if (!written.length) return written;
  await runBlocks(folder);
  await bumpStamp(folder);
  await joined(true);
  return written;
}

/** Whether the runs' context changed in anything but their notes. */
export function contextChanged(before: IndexedRun[], after: IndexedRun[]): boolean {
  const withoutNote = (rows: IndexedRun[]) => JSON.stringify(rows.map(({ note: _note, ...r }) => r));
  return withoutNote(before) !== withoutNote(after);
}

/**
 * After block definitions change: the blocks again. The results kept (derived/cache) read the run
 * files and the index, not the blocks: they stand.
 */
export async function refreshBlocks(folder: DataFolder): Promise<void> {
  await runBlocks(folder);
}
