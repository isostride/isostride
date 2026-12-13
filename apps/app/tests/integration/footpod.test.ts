import { describe, expect, it } from 'vitest';
import { straightStretches } from '@isostride/core/footpod';
import { PATHS, readJson } from '@isostride/core/fs';
import type { RunFile, RunsIndex } from '@isostride/core/kernel';
import { NO_FOOT_POD, dayOf, saveRunTag, writeGear, type Gear } from '@isostride/core/gear';
import type { FootpodFile } from '@isostride/core/footpod';
import { importFolder, podStretchesOf, recomputeEverything, refreshContext } from '@isostride/core/pipeline';
import { readSettings, writeSettings } from '@isostride/core/settings';
import { FILES, makeDataFolder, recordMeasure } from '../support/fixtures';

/** A PACE 3 run without a Stryd: its speed and distance the watch's own. */
const NO_POD = '2026-05-10_run_477396018242027726.fit';

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('Foot pod accuracy', () => {
  it('Foot pod run corrected', async () => {
    const folder = await makeDataFolder([FILES.pace4, NO_POD]);
    // The correction on, but no foot pod in the gear: every run the watch's own (requirement "Foot pod in the gear").
    await writeSettings(folder, { schemaVersion: 1, podCorrection: true });
    expect((await readSettings(folder)).podCorrection).toBe(true);
    await importFolder(folder);
    const index = async () => (await readJson<RunsIndex>(folder, PATHS.runsIndex))!.runs;
    const runFile = async (id: string) => (await readJson<RunFile>(folder, PATHS.runFile(id)))!;
    const [podId, plainId] = await (async () => {
      const rows = await index();
      return [rows.find((r) => r.metrics.includes('dev.formPower'))!.id, rows.find((r) => !r.metrics.includes('dev.formPower'))!.id];
    })();
    const rawPod = await runFile(podId);
    const rawPlain = await runFile(plainId);
    const before = median(straightStretches(rawPod.samples).map((x) => x.ratio)) - 1;
    expect(before).toBeGreaterThan(0.03);
    expect(rawPod.podCorrection).toBeUndefined();
    const judged = async (id: string) => (await readJson<FootpodFile>(folder, PATHS.footpod))!.runs.find((r) => r.id === id)!.judged;
    expect((await judged(podId))?.basis).toBe('watch');

    // The Stryd added to the gear on the day of its run: that run corrected, by its GPS, with no rebuild of the folder.
    const day = dayOf(rawPod.startTime);
    const stryd: Gear = { id: 'stryd', name: 'Stryd', type: 'footPod', from: day, to: day };
    await writeGear(folder, [stryd]);
    await refreshContext(folder);
    const pod = await runFile(podId);
    const plain = await runFile(plainId);
    // The pod's distance, laps and speed shorter and slower by its error, its stretches now as long as the GPS's.
    expect(pod.podCorrection).toMatchObject({ basis: 'gps', podId: 'stryd' });
    expect((await index()).find((r) => r.id === podId)).toMatchObject({ footPodId: 'stryd', footPod: 'Stryd' });
    expect(Math.abs(rawPod.distance / pod.distance - 1 - pod.podCorrection!.error)).toBeLessThan(0.005);
    const residual = Math.abs(median(straightStretches(pod.samples).map((x) => x.ratio)) - 1);
    await recordMeasure('podResidualPercent', Math.round(residual * 10000) / 100);
    expect(residual).toBeLessThan(0.005);
    // The run's stretches for the chart of its error against the pace: as recorded (read from its FIT file), not as corrected.
    const recorded = (await podStretchesOf(folder, podId))!;
    expect(recorded).toEqual(straightStretches(rawPod.samples));
    expect(median(recorded.map((x) => x.ratio)) - 1).toBeGreaterThan(0.03);
    expect(await podStretchesOf(folder, plainId)).toEqual(straightStretches(rawPlain.samples));
    expect(await podStretchesOf(folder, 'no-such-run')).toBeNull();
    // The judgement keeps the line the run takes and the model's line, for the same chart.
    expect((await judged(podId))?.line).toEqual(pod.podCorrection!.line);
    expect((await judged(podId))).toHaveProperty('model');
    const lapSum = pod.laps.reduce((n, l) => n + l.distance, 0);
    expect(Math.abs(lapSum / pod.distance - 1)).toBeLessThan(0.01);
    const speed = (r: RunFile) => median(r.samples.values.speed!.filter((v): v is number => v !== null && v > 1));
    expect(speed(pod)).toBeLessThan(speed(rawPod) * (1 - 0.03));
    expect(pod.samples.values.power).toEqual(rawPod.samples.values.power);
    for (const k of ['cadence', 'groundContactTime', 'verticalOscillation', 'heartRate']) expect(pod.samples.values[k]).toEqual(rawPod.samples.values[k]);
    // The step length from the corrected speed and the cadence (the watch's own was 13 % under the pod's speed's), the vertical ratio from it.
    const v = pod.samples.values;
    const moving = v.speed!.flatMap((x, i) => (x !== null && x > 2 && v.cadence![i]! > 140 && v.stepLength![i] !== null ? [i] : []));
    expect(Math.abs(median(moving.map((i) => (v.stepLength![i]! * v.cadence![i]!) / (v.speed![i]! * 60 * 1000))) - 1)).toBeLessThan(0.01);
    expect(Math.abs(median(moving.map((i) => v.verticalRatio![i]! / ((v.verticalOscillation![i]! / v.stepLength![i]!) * 100))) - 1)).toBeLessThan(0.01);
    expect(median(moving.map((i) => v.stepLength![i]! / rawPod.samples.values.stepLength![i]!))).toBeGreaterThan(1.02);
    expect((await index()).find((r) => r.id === podId)!.distance).toBeCloseTo(pod.distance, 6);
    // The run without a pod as recorded.
    expect(plain.distance).toBe(rawPlain.distance);
    expect(plain.podCorrection).toBeUndefined();

    expect((await judged(plainId))?.basis).toBe('watch');
    // A rebuild of the folder gives the same.
    await recomputeEverything(folder);
    expect((await runFile(podId)).distance).toBeCloseTo(pod.distance, 6);

    // The run set to the watch's own speed (requirement "Speed source of a run"): as recorded.
    await saveRunTag(folder, podId, { footPodOverride: NO_FOOT_POD });
    await refreshContext(folder);
    expect((await runFile(podId)).distance).toBe(rawPod.distance);
    expect((await index()).find((r) => r.id === podId)!.footPodId).toBeUndefined();
    await saveRunTag(folder, podId, {});
    await refreshContext(folder);
    expect((await runFile(podId)).podCorrection?.basis).toBe('gps');

    // Switched off: as recorded again, with no rebuild.
    await writeSettings(folder, { schemaVersion: 1, podCorrection: false });
    await refreshContext(folder);
    expect((await runFile(podId)).distance).toBe(rawPod.distance);
    expect((await runFile(podId)).podCorrection).toBeUndefined();
    expect((await index()).find((r) => r.id === podId)!.distance).toBe(rawPod.distance);
  });
});
