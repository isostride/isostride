import { describe, expect, it } from 'vitest';
import { segmentName, similarName } from '@isostride/core/compare';
import type { DataFolder } from '@isostride/core/fs';
import { PATHS } from '@isostride/core/fs';
import { EMPTY_PLAN, type Intensity, type Workout } from '@isostride/core/plan';
import { plannedRun } from '@isostride/core/planner';
import { readSettings } from '@isostride/core/settings';
import { steadyDef, syntheticRun } from '../support/synthetic';

/** A run read as the workout it was planned as, by the app's run screen and the MCP server alike (core/planner plannedRun), and the names the app gives segments. */
const folderWith = (files: Record<string, unknown>) => ({ name: 'mem', readText: async (p: string) => (files[p] === undefined ? null : JSON.stringify(files[p])) }) as unknown as DataFolder;

describe('A run as its planned workout', () => {
  // Four laps of 5 minutes at 4 m/s (4:10 /km), the heart rate 150, the power 280.
  const laps = [0, 1, 2, 3].map((i) => ({ start: i * 300, end: (i + 1) * 300, duration: 300, distance: 1200 }));
  const run = syntheticRun(1200, () => ({ speed: 4, heartRate: 150, power: 280 }) as never, laps as never);
  const day = run.startTime.slice(0, 10);
  const five = (intensity?: Intensity, kind: 'run' | 'recovery' | 'cooldown' = 'run') => ({ kind, target: 'time' as const, value: 300, ...(intensity ? { intensity } : {}) });
  const read = async (sections: Workout['sections'], on = day) => {
    const folder = folderWith({ [PATHS.plan]: { ...EMPTY_PLAN, schedule: [{ id: 'p', day: on, workout: { id: 'w', name: 'Fives', description: '', sport: 'run', sections } }] } });
    return plannedRun(folder, run, null, await readSettings(folder));
  };

  it('Each lap named by its step and held against what was asked', async () => {
    const r = (await read([five({ metric: 'pace', range: [240, 255] }), five({ metric: 'hr', range: [160, 170] }, 'recovery'), five({ metric: 'power', range: [270, 290] }), five(undefined, 'cooldown')]))!;
    expect(r).toMatchObject({ name: 'Fives', follows: true });
    expect(r.steps.map((s) => s.label)).toEqual(['Rep 1 of 2', 'Recovery', 'Rep 2 of 2', 'Cool-down']);
    expect(r.steps[0]).toMatchObject({ held: 'within', why: 'asked 4:00–4:15 /km, run 4:10 /km' });
    expect(r.steps[1].held).toBe('under');
    expect(r.steps[1].why).toBe('asked 160–170 bpm, run 150 bpm');
    expect(r.steps[2].why).toBe('asked 270–290 W, run 280 W');
    expect(r.steps[3]).toMatchObject({ held: null, why: null });
  });

  it('Repeats are counted; a run that does not follow keeps the name alone; another day has none', async () => {
    const r = (await read([{ repeat: 2, steps: [five(), five(undefined, 'recovery')] }]))!;
    expect(r.steps.map((s) => s.label)).toEqual(['Rep 1 of 2', 'Recovery', 'Rep 2 of 2', 'Recovery']);
    expect(await read([five(), five()])).toEqual({ name: 'Fives', follows: false, steps: [] });
    expect(await read([five()], '2020-01-01')).toBeNull();
  });
});

describe('The names of segments found like a part of a run', () => {
  const named = (name: string) => segmentName({ ...steadyDef(), name });
  it('Saved in English, shown as the runner reads them', () => {
    const name = similarName('route', { runStart: '2026-11-24T08:00:00', distance: 5200, pace: 310 });
    expect(name).toBe('Same route as Nov 24, 2026 · 5.2 km · 5:10 /km ±10 %');
    expect(named(name)).toContain('5.2 km · 5:10 /km ±10 %');
    expect(named(similarName('profile', null))).toBe('Same profile as the selection');
    expect(named('Same route as my loop')).toBe('Same route as my loop');
    expect(named('My hill')).toBe('My hill');
  });
});
