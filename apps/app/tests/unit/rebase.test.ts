import { describe, expect, it } from 'vitest';
import { changeDashboard, readDashboard, writeDashboard, type Tile } from '@isostride/core/dashboard';
import { alone, type DataFolder } from '@isostride/core/fs';
import { rebaseList, rebaseValues } from '@isostride/core/kernel';
import { changePlan, readPlan, writePlan, type PlanFile, type Workout } from '@isostride/core/plan';
import { changeScreens, readScreens, writeScreens } from '@isostride/core/settings';

/** What another tab or the agent wrote while a screen was open stays when that screen writes its own change. */
const memory = (): DataFolder => { const files = new Map<string, string>(); return { name: 'mem', readText: async (p: string) => files.get(p) ?? null, writeText: async (p: string, t: string) => { await Promise.resolve(); files.set(p, t); } } as unknown as DataFolder; };
const items = (text: string) => text.split(' ').filter(Boolean).map((x) => ({ id: x[0], v: x.slice(1) }));
const rebased = (now: string, from: string, to: string) => rebaseList(items(now), items(from), items(to), (x) => x.id).map((x) => x.id + x.v).join(' ');

describe('A change made to a list as it is now', () => {
  it('Added, changed and removed on either side: both are kept', () => {
    expect(rebased('a b c', 'a b', 'a b d')).toBe('a b d c');
    expect(rebased('a1 b', 'a b', 'a b1')).toBe('a1 b1');
    expect(rebased('a b c', 'a b', 'b')).toBe('b c');
    // Removed by the other, untouched here: it stays removed; changed here: it is back as changed.
    expect(rebased('a', 'a b', 'a b')).toBe('a');
    expect(rebased('a', 'a b', 'a b1')).toBe('a b1');
    expect(rebased('a1', 'a', 'a2')).toBe('a2');
  });
  it('A new order is kept, with what it does not know after the one it followed', () => {
    expect(rebased('a b x c', 'a b c', 'c a b')).toBe('c a b x');
    expect(rebased('c b a', 'a b c', 'a b c d')).toBe('c d b a');
    expect(rebased('', '', 'a b')).toBe('a b');
  });
  it('Values by name', () => {
    expect(rebaseValues({ a: 1, b: 2, c: 3 }, { a: 1, b: 2 }, { a: 5 })).toEqual({ a: 5, c: 3 });
  });
});

describe('Files the runner’s changes go to', () => {
  const workout = (id: string): Workout => ({ id, name: id, description: '', sport: 'run', sections: [{ kind: 'run', target: 'time', value: 600 }] } as unknown as Workout);

  it('Workouts planned in two tabs are both on the calendar', async () => {
    const folder = memory();
    await writePlan(folder, { ...await readPlan(folder), library: [workout('easy')] });
    const seen = await readPlan(folder);
    const planned = (id: string, day: string): PlanFile => ({ ...seen, schedule: [{ id, day, workout: workout('easy') }] as PlanFile['schedule'] });
    await Promise.all([changePlan(folder, seen, planned('p1', '2026-11-30')), changePlan(folder, seen, planned('p2', '2026-11-28'))]);
    expect((await readPlan(folder)).schedule.map((p) => p.day)).toEqual(['2026-11-28', '2026-11-30']);
    expect((await readPlan(folder)).library.map((w) => w.id)).toEqual(['easy']);
  });

  it('A tile pinned in another tab stays when the tiles are changed here', async () => {
    const folder = memory(), tile = (id: string): Tile => ({ id: `run:${id}`, kind: 'run', ref: id } as unknown as Tile);
    await writeDashboard(folder, [tile('a')]);
    await Promise.all([changeDashboard(folder, (all) => [...all, tile('b')]), changeDashboard(folder, (all) => [...all, tile('c')])]);
    expect((await readDashboard(folder)).map((t) => t.id)).toEqual(['run:a', 'run:b', 'run:c']);
  });

  it('What the Screens tab of Settings did not change is as the file has it', async () => {
    const folder = memory(), seen = await readScreens(folder);
    await writeScreens(folder, { ...seen, bins: { ...seen.bins, speed: 10 } });
    await changeScreens(folder, seen, { ...seen, bins: { ...seen.bins, cadence: 2 } });
    expect((await readScreens(folder)).bins).toMatchObject({ speed: 10, cadence: 2 });
  });

  it('Changes of one file go one after the other, and one that fails does not stop the next', async () => {
    const order: string[] = [];
    const slow = alone('x', async () => { order.push('a'); await new Promise((r) => setTimeout(r, 5)); order.push('a done'); throw new Error('full'); });
    const next = alone('x', async () => { order.push('b'); return 1; });
    await expect(slow).rejects.toThrow('full');
    await expect(next).resolves.toBe(1);
    expect(order).toEqual(['a', 'a done', 'b']);
  });
});
