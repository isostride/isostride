import { describe, expect, it } from 'vitest';
import { definitionFromRule, readDefinitions, ruleOf, writeDefinitions } from '@isostride/core/blocks';
import { changeCheckThresholds, changeGear, changeMeasurements, changeModel, changePodCorrection, changeSaved, changeTags, changeZones, deleteTagKind, readSaved, renameTagValue, usesTagKind } from '@isostride/core/edit';
import type { DataFolder } from '@isostride/core/fs';
import { addKind, readGear, readRunTags } from '@isostride/core/gear';
import { DEFAULT_ZONES, readSettings, withMeasurement, withoutMeasurement, type Measurement } from '@isostride/core/settings';

/** The runner's changes of the folder, the same from a screen and from a tool of the MCP server (core/edit): each changes what it names and nothing else. */
const memory = (): DataFolder => { const files = new Map<string, string>(); return { name: 'mem', readText: async (p: string) => files.get(p) ?? null, writeText: async (p: string, t: string) => { files.set(p, t); } } as unknown as DataFolder; };

describe('Changes of the settings', () => {
  it('The foot pods\' correction switched keeps the runner\'s zones and model', async () => {
    const folder = memory();
    await changeZones(folder, { cadence: [150, 160, 170] }, { cadence: 'higher' });
    await changeModel(folder, { load: 'trimpEdwards', fitnessDays: 50 });
    await changePodCorrection(folder, true);
    const s = await readSettings(folder);
    expect(s.podCorrection).toBe(true);
    expect(s.zones.cadence).toEqual([150, 160, 170]);
    expect(s.performance.load).toBe('trimpEdwards');
    expect(s.performance.fitnessDays).toBe(50);
  });

  it('With no zones of the runner\'s own the defaults stay defaults, whatever else is changed', async () => {
    const folder = memory();
    await changePodCorrection(folder, false);
    await changeModel(folder, { sex: 'female' });
    await changeCheckThresholds(folder, { easyRuns: 6 });
    const s = await readSettings(folder);
    expect(s.defaults).toBe(true);
    expect(s.zones).toMatchObject(DEFAULT_ZONES);
    expect(s.performance).toMatchObject({ sex: 'female', thresholds: { easyRuns: 6 } });
  });

  it('A measurement sets the value the loads take, and the model stays', async () => {
    const folder = memory();
    await changeModel(folder, { load: 'trimpEdwards' });
    await changeMeasurements(folder, (all) => withMeasurement(all, { day: '2026-01-05', kind: 'restHr', value: 44 }));
    const s = await readSettings(folder);
    expect(s.measurements).toHaveLength(1);
    expect(s.performance).toMatchObject({ restHr: 44, load: 'trimpEdwards' });
  });

  it('A value whose only entry is removed is again what it was before that entry', async () => {
    for (const own of [false, true]) {
      const folder = memory();
      if (own) {
        await changeZones(folder, { heartRate: [120, 140, 160, 175] });
        await changeModel(folder, { load: 'trimpEdwards' });
      }
      const before = await readSettings(folder);
      const entries: Measurement[] = [
        { day: '2026-01-05', kind: 'maxHr', value: 230 }, { day: '2026-01-05', kind: 'restHr', value: 40 }, { day: '2026-01-05', kind: 'thresholdPace', value: 250 },
        { day: '2026-01-05', kind: 'thresholdPower', value: 300 }, { day: '2026-01-05', kind: 'zones', metric: 'heartRate', value: [100, 120, 140, 160] },
      ];
      for (const m of entries) await changeMeasurements(folder, (all) => withMeasurement(all, m));
      expect((await readSettings(folder)).performance).toMatchObject({ maxHr: 230, restHr: 40, thresholdPace: 250, thresholdPower: 300 });
      // Another setting written meanwhile does not forget what they were.
      await changePodCorrection(folder, true);
      for (const m of entries) await changeMeasurements(folder, (all) => withoutMeasurement(all, m));
      const after = await readSettings(folder);
      expect(after.measurements ?? []).toEqual([]);
      expect(after.zones).toEqual(before.zones);
      expect(after.performance).toEqual(before.performance);
    }
  });

  it('Entries written at once are all kept', async () => {
    const folder = memory();
    await Promise.all(['2026-01-05', '2026-01-06', '2026-01-07'].map((day) => changeMeasurements(folder, (all) => withMeasurement(all, { day, kind: 'weight', value: 70 }))));
    expect((await readSettings(folder)).measurements).toHaveLength(3);
  });
});

describe('Changes of the gear and the tags', () => {
  const choosing = (key: string, value: string) => { const r = ruleOf({ type: 'run' }); return definitionFromRule(value, { ...r, runs: { ...r.runs, by: { [key]: { in: [value] } } } }); };

  it('Shoes renamed are renamed in the segments that choose by them', async () => {
    const folder = memory();
    await changeGear(folder, () => [{ id: 'g1', name: 'Old', type: 'shoes', from: '2026-01-01', to: null }]);
    await writeDefinitions(folder, [choosing('shoes', 'Old')]);
    await changeGear(folder, (all) => all.map((g) => ({ ...g, name: 'New' })));
    expect((await readGear(folder))[0].name).toBe('New');
    expect(JSON.stringify((await readDefinitions(folder))[0].params)).toContain('"shoes":{"in":["New"]}');
  });

  it('A value renamed and a kind deleted are followed by the segments', async () => {
    const folder = memory();
    await changeTags(folder, (f) => addKind(f, 'Surface', ['road', 'track'], 'k1'));
    await writeDefinitions(folder, [choosing('tag:k1', 'track')]);
    expect(await renameTagValue(folder, 'k1', 'nowhere', 'x')).toBe(false);
    expect(await renameTagValue(folder, 'k1', 'track', 'tartan')).toBe(true);
    expect((await readRunTags(folder)).dictionary.kinds?.[0].values).toEqual(['road', 'tartan']);
    const [renamed] = await readDefinitions(folder);
    expect(JSON.stringify(renamed.params)).toContain('tartan');
    expect(usesTagKind(renamed, 'k1')).toBe(true);
    await deleteTagKind(folder, 'k1');
    expect(usesTagKind((await readDefinitions(folder))[0], 'k1')).toBe(false);
    expect((await readRunTags(folder)).dictionary.kinds ?? []).toEqual([]);
  });

  it('A saved pivot is changed as the file holds it now', async () => {
    const folder = memory();
    const one = { id: 'a', name: 'A', query: 'rows=week', savedAt: '2026-01-01T00:00:00Z' };
    await changeSaved(folder, 'pivots', () => [one]);
    await changeSaved(folder, 'pivots', (now) => [...now, { ...one, id: 'b', name: 'B' }]);
    expect((await readSaved(folder, 'pivots')).map((p) => p.id)).toEqual(['a', 'b']);
    expect(await readSaved(folder, 'analyses')).toEqual([]);
  });
});
