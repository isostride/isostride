import { describe, expect, it } from 'vitest';
import { straightStretches } from '@/lib/footpod';
import { PATHS, readJson } from '@/lib/fs';
import type { RunFile, RunsIndex } from '@/lib/kernel';
import { importFolder, recomputeEverything } from '@/lib/pipeline';
import { readSettings, writeSettings } from '@/lib/settings';
import { FILES, makeDataFolder, recordMeasure } from '../support/fixtures';

/** A PACE 3 run without a Stryd: its speed and distance the watch's own. */
const NO_POD = '2026-05-10_run_477396018242027726.fit';

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('Foot pod accuracy', () => {
  it('Foot pod run corrected', async () => {
    const folder = await makeDataFolder([FILES.pace4, NO_POD]);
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

    await writeSettings(folder, { schemaVersion: 1, podCorrection: true });
    expect((await readSettings(folder)).podCorrection).toBe(true);
    await recomputeEverything(folder);
    const pod = await runFile(podId);
    const plain = await runFile(plainId);
    // The pod's distance, laps and speed shorter and slower by its error, its stretches now as long as the GPS's.
    expect(pod.podCorrection?.basis).toBe('gps');
    expect(Math.abs(rawPod.distance / pod.distance - 1 - pod.podCorrection!.error)).toBeLessThan(0.005);
    const residual = Math.abs(median(straightStretches(pod.samples).map((x) => x.ratio)) - 1);
    await recordMeasure('podResidualPercent', Math.round(residual * 10000) / 100);
    expect(residual).toBeLessThan(0.005);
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

    // Switched off: both as recorded again.
    await writeSettings(folder, { schemaVersion: 1, podCorrection: false });
    await recomputeEverything(folder);
    expect((await runFile(podId)).distance).toBe(rawPod.distance);
    expect((await runFile(podId)).podCorrection).toBeUndefined();
  });
});
