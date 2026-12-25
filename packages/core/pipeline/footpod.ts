import { correctionOf, corrected, judgeAll, needsRewrite, podRun, straightStretches, type FootpodFile, type PodRun, type PodStretch } from '@isostride/core/footpod';
import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';
import { dayOf, footPodOf, readGear, readRunTags, shoesOf } from '@isostride/core/gear';
import { indexRow, parseFit, runFileOf } from '@isostride/core/ingest';
import { ALGORITHM_VERSION, type RunFile, type RunsIndex } from '@isostride/core/kernel';
import { buildWindows } from '@isostride/core/prepare';
import { readSettings } from '@isostride/core/settings';

/**
 * Each run's speed and distance as its foot pod says (requirements "Foot pod judged against GPS", "Foot pod in the
 * gear", "Speed source of a run"): the pod the gear lists on the run's day, or the one set on the run, judged with
 * by the GPS of the runs in its shoes; the run's file written again only where the correction it holds is not the
 * one it is judged to take (the setting switched, a pod added, its factor changed, the run set to another), from its
 * FIT file when it held another. The index's rows of those runs follow. The ids of the runs written again.
 */
export async function applyFootPods(folder: DataFolder): Promise<string[]> {
  const file = await readJson<FootpodFile>(folder, PATHS.footpod);
  const index = await readJson<RunsIndex>(folder, PATHS.runsIndex);
  if (!file || !index) return [];
  const [gear, tags, settings] = await Promise.all([readGear(folder), readRunTags(folder), readSettings(folder)]);
  const runs = await current(folder, file.runs, index);
  // Each run's pod, and its shoes: the runs of each pair judged apart.
  const judged = judgeAll(runs, (r) => {
    const day = dayOf(r.startTime);
    const tag = tags.tags[r.id];
    return { ...footPodOf(gear, tag?.footPodOverride, day), shoesId: shoesOf(gear, tag?.shoesOverride, day).shoes?.id ?? null };
  });
  const on = settings.podCorrection === true;
  const rows = new Map(index.runs.map((r, i) => [r.id, i]));
  const done: string[] = [];
  const next: PodRun[] = [];
  for (const r of runs) {
    const j = judged.get(r.id)!;
    const want = on ? correctionOf(j) : null;
    const seen = { basis: j.basis, podId: j.podId, error: j.error, ...(j.group ? { group: j.group } : {}), line: j.line, model: j.model ?? null };
    if (!needsRewrite(r.applied, want) || !rows.has(r.id)) { next.push({ ...r, judged: seen }); continue; }
    const k = rows.get(r.id)!;
    const was = await readJson<RunFile>(folder, PATHS.runFile(r.id));
    if (!was) { next.push({ ...r, judged: seen }); continue; }
    // A file corrected before is read again from its FIT file: the correction taken from what was recorded.
    const raw = was.podCorrection ? runFileOf(parseFit(await folder.readBytes(was.file)), was.file) : was;
    const c = want ? corrected(raw, want.line) : null;
    const written: RunFile = c ? { ...raw, ...c, windows: buildWindows(c.samples), podCorrection: want! } : raw;
    await writeJson(folder, PATHS.runFile(r.id), written);
    // Read again from its FIT file it holds no video's values any more: applyVideos, next, writes them again.
    const { videos: _videos, ...row } = index.runs[k];
    index.runs[k] = { ...row, ...indexRow(written) };
    const { applied: _applied, ...rest } = r;
    next.push({ ...rest, ...(want ? { applied: want } : {}), judged: seen });
    done.push(r.id);
  }
  if (done.length) await writeJson(folder, PATHS.runsIndex, index);
  await writeJson(folder, PATHS.footpod, { algorithmVersion: ALGORITHM_VERSION, runs: next } satisfies FootpodFile);
  return done;
}

/**
 * The runs of the folder in derived/footpod.json: one imported before the foot pod was judged on every run (only the
 * Stryd's were) read from its file once, so a watch's runs with a pod added to the gear later are judged too.
 */
async function current(folder: DataFolder, runs: PodRun[], index: RunsIndex): Promise<PodRun[]> {
  const known = new Map(runs.map((r) => [r.id, r]));
  const out: PodRun[] = [];
  for (const row of index.runs) {
    const had = known.get(row.id);
    if (had) { out.push(had); continue; }
    const f = await readJson<RunFile>(folder, PATHS.runFile(row.id));
    if (!f) continue;
    // A file holding a correction is judged by what was recorded.
    const raw = f.podCorrection ? runFileOf(parseFit(await folder.readBytes(f.file)), f.file) : f;
    out.push({ ...podRun(raw), ...(f.podCorrection ? { applied: f.podCorrection } : {}) });
  }
  return out;
}

/**
 * A run's straight GPS stretches as recorded (for the chart of the pod's error against the pace, requirement "Foot pod
 * error by pace of a run"): from its FIT file when its file holds a correction, so each stretch shows the pod's own
 * error; null when the run's file is not there.
 */
export async function podStretchesOf(folder: DataFolder, runId: string): Promise<PodStretch[] | null> {
  const f = await readJson<RunFile>(folder, PATHS.runFile(runId));
  if (!f) return null;
  const raw = f.podCorrection ? runFileOf(parseFit(await folder.readBytes(f.file)), f.file) : f;
  return straightStretches(raw.samples);
}
