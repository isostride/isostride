import { describe, expect, it } from 'vitest';
import { definitionFromRule, readDefinitions, ruleOf, writeDefinitions, type BlockInstancesFile } from '@isostride/core/blocks';
import { instancesOf } from '@isostride/core/detection';
import { PATHS, readJson } from '@isostride/core/fs';
import { readRunTags, writeGear, writeRunTags } from '@isostride/core/gear';
import type { RunsIndex } from '@isostride/core/kernel';
import { writeSettings } from '@isostride/core/settings';
import { bumpStamp, cached, dataStamp, importFolder, refreshBlocks, refreshContext } from '@isostride/core/pipeline';
import { FILES, makeDataFolder, recordMeasure } from '../support/fixtures';
import type { NodeFolder } from '../support/nodeFolder';

/** Counts the run files read from the folder from now on. */
function countRunReads(folder: NodeFolder): string[] {
  const reads: string[] = [];
  const readText = folder.readText.bind(folder);
  folder.readText = async (p: string) => { if (p.startsWith(`${PATHS.runs}/`)) reads.push(p); return readText(p); };
  return reads;
}

describe('Computed once and cached', () => {
  it('Results kept for the data as it is', async () => {
    const folder = await makeDataFolder([FILES.pace3, FILES.pace4First, FILES.pace4]);
    await importFolder(folder);
    const all = definitionFromRule('All runs', ruleOf({ type: 'run' }));
    const key = JSON.stringify([all]);
    const reads = countRunReads(folder);
    // The first time the segments of a rule are computed from the run files and kept.
    const first = await cached(folder, 'instances', key, () => instancesOf(folder, [all]));
    expect(first.hit).toBe(false);
    expect(first.value[all.id]).toHaveLength(3);
    expect(reads.length).toBe(3);
    // The second time they are read back, no run file read; another key is computed apart.
    reads.length = 0;
    const second = await cached(folder, 'instances', key, () => instancesOf(folder, [all]));
    expect(second).toEqual({ value: first.value, hit: true });
    await recordMeasure('cachedResultRunFilesRead', reads.length);
    expect(reads).toEqual([]);
    expect((await cached(folder, 'instances', '[]', async () => ({}))).hit).toBe(false);
    // A change of the data (a new stamp) drops what was kept.
    const stamp = await dataStamp(folder);
    await bumpStamp(folder);
    expect(await dataStamp(folder)).not.toBe(stamp);
    expect((await cached(folder, 'instances', key, () => instancesOf(folder, [all]))).hit).toBe(false);
    // A change of the blocks keeps it (the results read the runs, not the blocks), so
    // does an import of no new run.
    await refreshBlocks(folder);
    expect((await cached(folder, 'instances', key, () => instancesOf(folder, [all]))).hit).toBe(true);
    await importFolder(folder);
    expect((await cached(folder, 'instances', key, () => instancesOf(folder, [all]))).hit).toBe(true);
  });

  it('Context change without detection', async () => {
    const folder = await makeDataFolder([FILES.pace3, FILES.pace4First, FILES.pace4]);
    await importFolder(folder);
    // A kept block of whole runs, its instances detected.
    await writeDefinitions(folder, [definitionFromRule('All runs', ruleOf({ type: 'run' }))]);
    await refreshBlocks(folder);
    const instances = async () => (await readJson<BlockInstancesFile>(folder, PATHS.blockInstances))!.instances;
    expect((await instances()).length).toBe(3);
    expect((await instances()).every((i) => i.context.run.shoes === null)).toBe(true);

    // New shoes: detection would find the same segments, so the context is written into them; no run file read.
    const reads = countRunReads(folder);
    await writeGear(folder, [{ id: 's', name: 'Shoes S', type: 'shoes', from: '2026-01-01', to: null }]);
    expect(await refreshContext(folder)).toBe('rejoined');
    await recordMeasure('contextChangeRunFilesRead', reads.length);
    expect(reads).toEqual([]);
    expect((await instances()).every((i) => i.context.run.shoes === 'Shoes S')).toBe(true);
    expect((await instances()).length).toBe(3);

    // A kept rule filtering by shoes: a change of shoes can change its segments, so detection runs.
    const [def] = await readDefinitions(folder);
    await writeDefinitions(folder, [{ ...def, params: { ...def.params, runs: { ...(def.params as { runs: { by: object } }).runs, by: { shoes: { in: ['Shoes T'] } } } } as unknown as typeof def.params }]);
    await refreshBlocks(folder);
    expect((await instances()).length).toBe(0);
    await writeGear(folder, [{ id: 't', name: 'Shoes T', type: 'shoes', from: '2026-01-01', to: null }]);
    expect(await refreshContext(folder)).toBe('detected');
    expect((await instances()).length).toBe(3);
  });

  it('A rule by a value of the Log follows the Log', async () => {
    // Comparing A and B by body weight: the runs of 25 and 27 May and of 9 Nov; a kept segment of the runs at 71 kg or less.
    const folder = await makeDataFolder([FILES.pace3, FILES.pace4First, FILES.pace4]);
    await importFolder(folder);
    const light = ruleOf({ type: 'run' });
    light.runs.by = { 'measured:weight': { min: null, max: 71 } };
    await writeDefinitions(folder, [definitionFromRule('Light', light)]);
    await refreshBlocks(folder);
    const instances = async () => (await readJson<BlockInstancesFile>(folder, PATHS.blockInstances))!.instances;
    // No weight in the Log: no run is taken.
    expect((await instances()).length).toBe(0);
    // 72 kg from May, 70 kg from July: the context changed in what the rule reads, so detection runs, and takes the run of November.
    await writeSettings(folder, { schemaVersion: 1, measurements: [{ day: '2026-05-01', kind: 'weight', value: 72 }, { day: '2026-07-01', kind: 'weight', value: 70 }] });
    expect(await refreshContext(folder)).toBe('detected');
    expect((await instances()).map((i) => i.runId)).toEqual(['20261109-190552']);
    // The Log unchanged: the context is written into the instances, no detection.
    expect(await refreshContext(folder)).toBe('rejoined');
  });

  it('Kept results stand when a change does not touch them', async () => {
    // A review of repeated computation found: a note or a block changed dropped every result kept.
    const folder = await makeDataFolder([FILES.pace3, FILES.pace4]);
    await importFolder(folder);
    const all = definitionFromRule('All runs', ruleOf({ type: 'run' }));
    const key = JSON.stringify([all]);
    const instances = () => cached(folder, 'instances', key, () => instancesOf(folder, [all]));
    expect((await instances()).hit).toBe(false);
    const index = (await readJson<RunsIndex>(folder, PATHS.runsIndex))!;
    // A note: the results stand.
    const tags = await readRunTags(folder);
    await writeRunTags(folder, { ...tags, tags: { [index.runs[0].id]: { note: 'windy' } } });
    await refreshContext(folder);
    expect((await instances()).hit).toBe(true);
    // A block kept: they stand.
    await writeDefinitions(folder, [all]);
    await refreshBlocks(folder);
    expect((await instances()).hit).toBe(true);
    // Shoes: the runs' context changed, they are computed again.
    await writeGear(folder, [{ id: 's', name: 'Shoes S', type: 'shoes', from: '2026-01-01', to: null }]);
    await refreshContext(folder);
    expect((await instances()).hit).toBe(false);
  });
});

