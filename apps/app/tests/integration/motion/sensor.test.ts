import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readDefinitions, writeDefinitions, type BlockInstance } from '@isostride/core/blocks';
import { PATHS, readJson, readManifest, writeJson } from '@isostride/core/fs';
import type { MetricsFile, RunFile, RunsIndex } from '@isostride/core/kernel';
import { videosLacking, type Summary } from '@isostride/core/motion';
import { applyVideos, dataStamp, importFolder, recomputeEverything, refreshContext, refreshVideos } from '@isostride/core/pipeline';
import { buildWindows } from '@isostride/core/prepare';
import { readSettings, writeSettings } from '@isostride/core/settings';
import { FILES, makeDataFolder } from '../../support/fixtures';
import type { NodeFolder } from '../../support/nodeFolder';
import { steadyDef } from '../../support/synthetic';

const RUN = { analysis_duration_s: 4, cadence_spm: 176, cadence_unreliable: false, avg_ground_contact_ms: 230, avg_flight_time_ms: 111, vertical_oscillation_cm: 8.4, avg_trunk_lean: 6, avg_overstride_cm: 20, avg_tibia_angle: 5, avg_landing_knee_angle: 160, knee_flexion_range: 22, pelvis_braking: 4.1, slow_motion: [], step_count: 11, camera_view: 'side' };

let folder: NodeFolder;
const index = async () => (await readJson<RunsIndex>(folder, PATHS.runsIndex))!;
const runOf = async (id: string) => (await readJson<RunFile>(folder, PATHS.runFile(id)))!;
const catalog = async () => (await readJson<MetricsFile>(folder, PATHS.metrics))!.metrics.map((m) => m.key).filter((k) => k.startsWith('video.'));
/** Where a run has the values of a metric: the seconds of its samples. */
const seconds = (r: RunFile, key = 'video.cadence') => r.samples.t.filter((_, i) => (r.samples.values[key]?.[i] ?? null) !== null);

/** An analysis as the Motion screen keeps it, recorded `at` seconds into a run. */
async function film(id: string, run: RunFile, at: number, over: Partial<Summary> = {}, measured: Partial<typeof RUN> = {}, from = 0): Promise<void> {
  const recordedAt = new Date(Date.parse(run.startTime) + (at - from) * 1000).toISOString();
  const r = { ...RUN, ...measured };
  await writeJson(folder, `${PATHS.motion}/${id}/analysis.json`, { id, options: { from }, report: { run: r, evaluation: { overall_score: 81 } }, poses: [] });
  await writeJson(folder, `${PATHS.motion}/${id}/summary.json`, { id, name: id, createdAt: 1, recordedAt, seconds: 4, from, measuredAt: 1, ...over });
}
const change = async (id: string, over: Partial<Summary>) => {
  const at = `${PATHS.motion}/${id}/summary.json`;
  await writeJson(folder, at, { ...(await readJson<Summary>(folder, at))!, ...over });
};

describe('A video is a sensor of its run', () => {
  let first: RunFile;
  let second: RunFile;
  let plain: string;

  beforeAll(async () => {
    folder = await makeDataFolder([FILES.pace3, FILES.pace4]);
    await writeDefinitions(folder, [{ ...steadyDef({ paceMin: null, paceMax: null, gradeMax: 1, cvMax: 1, effortBeforeMax: null }), id: 'any' }]);
    await importFolder(folder);
    const { runs } = await index();
    [first, second] = await Promise.all(runs.slice(0, 2).map((r) => runOf(r.id)));
    plain = JSON.stringify(await runOf(first.id));
  });
  // Each on its own, in any order: no video, the runs as imported
  beforeEach(async () => { await folder.remove(PATHS.motion); await refreshVideos(folder); });

  it('Its values are in the samples of the seconds it shows, named and with its source', async () => {
    await film('a', first, 600);
    expect(await videosLacking(folder, (await index()).runs)).toBe(true);
    const stamp = await dataStamp(folder);
    expect(await refreshVideos(folder)).toEqual([first.id]);
    const run = await runOf(first.id);
    const at = seconds(run);
    expect(at.length).toBeGreaterThan(0);
    expect(at.every((t) => t >= 590 && t <= 614)).toBe(true);
    const i = run.samples.t.indexOf(at[0]);
    expect(Object.fromEntries(Object.entries(run.samples.values).filter(([k]) => k.startsWith('video.')).map(([k, v]) => [k, v![i]]))).toEqual({
      'video.cadence': 176, 'video.groundContactTime': 230, 'video.flightTime': 111, 'video.verticalOscillation': 84, 'video.trunkLean': 6, 'video.footAhead': 20,
      'video.shinAngle': 5, 'video.kneeAtLanding': 160, 'video.kneeBend': 22, 'video.pelvisBraking': 4.1, 'video.score': 81,
    });
    expect(run.sources['video.cadence']).toBe('video');
    expect(run.metrics.find((m) => m.key === 'video.cadence')).toMatchObject({ name: 'Cadence (video)', unit: 'spm', origin: 'video' });
    expect(run.windows).toEqual(buildWindows(run.samples));
    expect(run.windows.values['video.cadence']![Math.floor(at[0] / 10)]).toBe(176);
    // The watch's own values stay as they were
    const was = JSON.parse(plain) as RunFile;
    for (const [k, v] of Object.entries(was.samples.values)) expect(run.samples.values[k]).toEqual(v);
    expect((await index()).runs.find((r) => r.id === first.id)!.metrics).toContain('video.score');
    expect(await catalog()).toHaveLength(11);
    expect(await dataStamp(folder)).not.toBe(stamp);
    expect((await readManifest(folder))!.joined).toBe(true);
  });

  it('The segments of the run have them, and those without the video do not', async () => {
    await film('a', first, 600);
    await refreshVideos(folder);
    const all = (await readJson<{ instances: BlockInstance[] }>(folder, PATHS.blockInstances))!.instances;
    const [with_, without] = [true, false].map((is) => all.filter((i) => i.runId === first.id && (i.start <= 600 && i.end > 604) === is));
    expect(with_.length).toBeGreaterThan(0);
    expect(with_.every((i) => i.metrics['video.cadence'] === 176)).toBe(true);
    expect(without.every((i) => (i.metrics['video.cadence'] ?? null) === null)).toBe(true);
    expect((await readDefinitions(folder)).length).toBe(1);
  });

  it('Nothing changed: nothing is written', async () => {
    await film('a', first, 600);
    await refreshVideos(folder);
    const written = await fs.stat(path.join(folder.root, PATHS.runsIndex));
    expect(await videosLacking(folder, (await index()).runs)).toBe(false);
    expect(await refreshVideos(folder)).toEqual([]);
    expect((await fs.stat(path.join(folder.root, PATHS.runsIndex))).mtimeMs).toBe(written.mtimeMs);
  });

  it('Given another time, another run or measured anew, the values follow it', async () => {
    await film('a', first, 600);
    await refreshVideos(folder);
    await change('a', { recordedAt: new Date(Date.parse(first.startTime) + 900_000).toISOString() });
    expect(await refreshVideos(folder)).toEqual([first.id]);
    expect(seconds(await runOf(first.id)).every((t) => t >= 890 && t <= 914)).toBe(true);
    // Tied by hand to a run it was not recorded in: no second of it is known
    await change('a', { runId: second.id });
    await refreshVideos(folder);
    expect(seconds(await runOf(first.id))).toEqual([]);
    expect(await catalog()).toEqual([]);
    await film('a', first, 600, { measuredAt: 2 }, { cadence_spm: 181 });
    await refreshVideos(folder);
    expect(Math.max(...(await runOf(first.id)).samples.values['video.cadence']!.map((v) => v ?? 0))).toBe(181);
  });

  it('The part analysed starts later in the video than the recording, in an old analysis too', async () => {
    await film('a', first, 600, { from: undefined, measuredAt: undefined }, {}, 30);
    await refreshVideos(folder);
    const at = seconds(await runOf(first.id));
    expect(at.length).toBeGreaterThan(0);
    expect(at.every((t) => t >= 590 && t <= 614)).toBe(true);
  });

  it('Two videos of one run, and one second of both: the later analysis', async () => {
    await film('a', first, 600);
    await film('b', first, 602, { createdAt: 2, measuredAt: 5 }, { cadence_spm: 190 });
    await film('c', second, 60, { createdAt: 3 });
    expect((await refreshVideos(folder)).sort()).toEqual([first.id, second.id].sort());
    const run = await runOf(first.id);
    const at = (t: number) => run.samples.values['video.cadence']![run.samples.t.findIndex((s) => s >= t)];
    expect(at(603)).toBe(190);
    expect(seconds(await runOf(second.id)).length).toBeGreaterThan(0);
    await folder.remove(`${PATHS.motion}/c`);
    expect(await refreshVideos(folder)).toEqual([second.id]);
  });

  it('A watch that writes every few seconds: the sample nearest to the video, none in a pause', async () => {
    const at = async (second: number) => { await film('a', first, second); await refreshVideos(folder); return seconds(await runOf(first.id)); };
    // The same run with a sample every 9 s and nothing between 700 s and 800 s
    const kept = first.samples.t.flatMap((t, i) => (Math.round(t) % 9 === 0 && (t < 700 || t > 800) ? [i] : []));
    const thin = <T>(xs: T[]) => kept.map((i) => xs[i]);
    const { t, distance, lat, lon, values } = first.samples;
    const samples = { t: thin(t), distance: thin(distance), lat: thin(lat), lon: thin(lon), values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, thin(v!)])) };
    await writeJson(folder, PATHS.runFile(first.id), { ...first, samples, windows: buildWindows(samples) });
    try {
      const nearest = samples.t.filter((s) => s > 600 && s < 612)[0];
      expect(await at(nearest + 1)).toEqual([nearest]);
      expect(await at(750)).toEqual([]);
    } finally {
      await folder.remove(PATHS.motion);
      await refreshVideos(folder);
      await writeJson(folder, PATHS.runFile(first.id), first);
    }
  });

  it('No run in it, a day alone, no run by choice or a file cut off: no values', async () => {
    for (const over of [{ recordedAt: null, recordedDay: '2026-11-14' }, { runId: null }]) {
      await film('a', first, 600, over);
      await refreshVideos(folder);
      expect(seconds(await runOf(first.id))).toEqual([]);
    }
    await film('a', first, 600, {}, { cadence_spm: 60 });   // no run looks like that
    await refreshVideos(folder);
    expect(seconds(await runOf(first.id))).toEqual([]);
    await folder.writeText(`${PATHS.motion}/a/summary.json`, '{"id": "a", "rec');
    await refreshVideos(folder);
    expect((await index()).runs.some((r) => r.videos)).toBe(false);
    expect(await catalog()).toEqual([]);
  });

  it('From the front, in slow motion or with too few frames only what those show', async () => {
    const keys = async (measured: object) => {
      await film('a', first, 600, { measuredAt: Math.random() }, measured as Partial<typeof RUN>);
      await refreshVideos(folder);
      return Object.keys((await runOf(first.id)).samples.values).filter((k) => k.startsWith('video.'));
    };
    const front = await keys({ camera_view: 'front', avg_trunk_lean: null, avg_overstride_cm: null });
    expect(front).toContain('video.cadence');
    expect(front.some((k) => ['video.score', 'video.trunkLean', 'video.footAhead'].includes(k))).toBe(false);
    const slow = await keys({ slow_motion: [[0, 4]], cadence_spm: null, avg_ground_contact_ms: null, avg_flight_time_ms: null });
    expect(slow).toContain('video.trunkLean');
    expect(slow.some((k) => ['video.score', 'video.cadence', 'video.groundContactTime'].includes(k))).toBe(false);
    expect(await keys({ cadence_unreliable: true })).not.toContain('video.cadence');
  });

  it('Everything recomputed, or a run written again by its foot pod: the values are there', async () => {
    await film('a', first, 600);
    await refreshVideos(folder);
    await recomputeEverything(folder);
    expect(seconds(await runOf(first.id)).length).toBeGreaterThan(0);
    await writeSettings(folder, { ...(await readSettings(folder)), podCorrection: true });
    await refreshContext(folder);
    expect(seconds(await runOf(first.id)).length).toBeGreaterThan(0);
    await writeSettings(folder, { ...(await readSettings(folder)), podCorrection: false });
    await refreshContext(folder);
    expect(seconds(await runOf(first.id)).length).toBeGreaterThan(0);
    // The last analysis deleted: the run is as it was imported
    await folder.remove(PATHS.motion);
    await applyVideos(folder);
    expect(JSON.parse(JSON.stringify(await runOf(first.id)))).toEqual(JSON.parse(plain));
  });
});
