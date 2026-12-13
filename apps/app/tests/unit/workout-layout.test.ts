import { describe, expect, it } from 'vitest';
import { followsPattern, ruleOf, shapeName, SAVED_WORDS } from '@isostride/core/blocks';
import {
  WORKOUT_TOLERANCE, anchorsOf, comparable, estimate, followsWorkout, heldOf, intensityRange, isRepeat, matchRuns, stepsInOrder, workoutLayout, workoutOfLaps,
  type Planned, type Workout,
} from '@isostride/core/plan';

// A workout and runs as the runner's (COROS, December 2026): 6 × 3 min with 2 min between, the warm-up ended at the lap button.
const SIX_BY_THREE: Workout = {
  id: 'w-6x3', name: 'Interwały 6×3 min', description: '', sport: 'run',
  sections: [
    { kind: 'warmup', target: 'distance', value: 2000, intensity: { metric: 'hr', zone: 1 } },
    { repeat: 6, steps: [{ kind: 'run', target: 'time', value: 180, intensity: { metric: 'pace', zone: 5 } }, { kind: 'recovery', target: 'time', value: 120 }] },
    { kind: 'cooldown', target: 'distance', value: 1500 },
  ],
};
const lap = (duration: number, distance: number) => ({ duration, distance });
const DONE = [lap(628, 1832), lap(180, 741), lap(120, 309), lap(180, 749), lap(120, 307), lap(180, 736), lap(120, 277), lap(180, 762), lap(120, 260), lap(180, 750), lap(120, 296), lap(180, 734), lap(120, 302), lap(303, 832)];
const FOUR_BY_TEN = [lap(663, 1853), lap(600, 2298), lap(120, 286), lap(600, 2325), lap(120, 303), lap(600, 2326), lap(120, 285), lap(600, 2327), lap(120, 292), lap(438, 1248)];

describe('Workouts and segments as one structure', () => {
  it("A workout's steps are its layout of laps", () => {
    const layout = workoutLayout(SIX_BY_THREE);
    expect(layout).toHaveLength(14);
    expect(layout[0]).toEqual({ kind: 'free', target: 0, effort: false });
    expect(layout[1]).toEqual({ kind: 'time', target: 180, effort: true });
    expect(layout[2]).toEqual({ kind: 'time', target: 120, effort: false });
    expect(layout[13]).toEqual({ kind: 'free', target: 0, effort: false });
    expect(comparable(layout)).toBe(true);
    // A run of one step is no layout to compare by.
    expect(comparable(workoutLayout({ ...SIX_BY_THREE, sections: [{ kind: 'run', target: 'time', value: 2700 }] }))).toBe(false);

    // The run done as it follows it, as the segment of Analysis reads it too; another does not.
    expect(followsWorkout(DONE, layout)).toBe(true);
    expect(followsPattern(DONE.map((l, i) => ({ ...l, start: i, end: i + 1 })), layout, WORKOUT_TOLERANCE)).toBe(true);
    expect(followsWorkout(FOUR_BY_TEN, layout)).toBe(false);
    expect(followsWorkout(DONE.slice(0, 13), layout)).toBe(false);

    // The segment of its reps named by the workout.
    expect(shapeName({ type: 'pattern', laps: layout, tolerance: WORKOUT_TOLERANCE, workout: SIX_BY_THREE.name }, SAVED_WORDS)).toBe('Reps of the workout Interwały 6×3 min');
    expect(ruleOf({ type: 'pattern', laps: layout, tolerance: WORKOUT_TOLERANCE }).pick).toBe('all');
  });

  it("A run's laps read as a workout", () => {
    const w = workoutOfLaps(FOUR_BY_TEN, '4 × 10 min')!;
    expect(w.sport).toBe('run');
    expect(w.sections).toHaveLength(3);
    // The warm-up and the cool-down ended at the lap button: 663 s of 1853 m is neither a whole time nor a whole distance.
    expect(w.sections[0]).toEqual({ kind: 'warmup', target: 'open' });
    expect(w.sections[2]).toEqual({ kind: 'cooldown', target: 'open' });
    const reps = w.sections[1];
    expect(isRepeat(reps) && reps.repeat).toBe(4);
    if (!isRepeat(reps)) return;
    expect(reps.steps[0]).toMatchObject({ kind: 'run', target: 'time', value: 600, intensity: { metric: 'pace', range: [255, 265] } });
    expect(reps.steps[1]).toEqual({ kind: 'recovery', target: 'time', value: 120 });
    // Read back, it is the layout the run follows.
    expect(followsWorkout(FOUR_BY_TEN, workoutLayout(w))).toBe(true);
    // Reps of a distance: 1 km in an odd time is a distance.
    const km = workoutOfLaps([lap(900, 2400), lap(236, 1000), lap(90, 250), lap(237.2, 1000.5), lap(90, 240), lap(600, 1700)], 'km')!;
    expect(km.sections[1]).toMatchObject({ repeat: 2, steps: [{ kind: 'run', target: 'distance', value: 1000 }, { kind: 'recovery', target: 'time', value: 90 }] });
    // An even run has no reps.
    expect(workoutOfLaps([lap(300, 1000), lap(300, 1000), lap(300, 1000)], 'easy')).toBeNull();
  });

  it("A step's intensity and how a lap held it", () => {
    const basis = { thresholdPace: 240, lthr: 170, thresholdPower: 300, zones: { heartRate: [114, 133, 152, 171], speed: [360, 315, 285, 255] } };
    expect(intensityRange({ metric: 'hr', zone: 2 }, basis)).toEqual({ metric: 'hr', lo: 114, hi: 133 });
    expect(intensityRange({ metric: 'hr', zone: 5 }, basis)).toEqual({ metric: 'hr', lo: 171, hi: null });
    // Pace zones from the slowest: zone 5 is faster than 4:15, zone 1 slower than 6:00.
    expect(intensityRange({ metric: 'pace', zone: 5 }, basis)).toEqual({ metric: 'pace', lo: null, hi: 255 });
    expect(intensityRange({ metric: 'pace', zone: 1 }, basis)).toEqual({ metric: 'pace', lo: 360, hi: null });
    // A percent of the threshold pace is of its speed: 105 % is the faster end.
    const pct = intensityRange({ metric: 'pace', percent: [95, 105] }, basis)!;
    expect(pct.lo).toBeCloseTo(228.6, 1);
    expect(pct.hi).toBeCloseTo(252.6, 1);
    expect(intensityRange({ metric: 'pace', percent: [95, 105] }, { ...basis, thresholdPace: null })).toBeNull();
    expect(intensityRange({ metric: 'power', range: [280, 260] }, basis)).toEqual({ metric: 'power', lo: 260, hi: 280 });

    expect(heldOf(pct, 240)).toBe('within');
    expect(heldOf(pct, 260)).toBe('under');
    expect(heldOf(pct, 220)).toBe('over');
    expect(heldOf({ metric: 'hr', lo: 114, hi: 133 }, 140)).toBe('over');
    expect(heldOf({ metric: 'hr', lo: 114, hi: 133 }, 100)).toBe('under');

    const steps = stepsInOrder(SIX_BY_THREE);
    expect(steps.map((s) => s.rep)).toEqual([null, 1, null, 2, null, 3, null, 4, null, 5, null, 6, null, null]);
    expect(steps[0].reps).toBe(6);
  });

  it('The run of a planned workout found by its laps', () => {
    const anchors = anchorsOf({ restHr: 50, maxHr: 190, lthr: 170, thresholdPace: 240, thresholdPower: null, zones: {} }, { load: 'rtss', sex: 'male' });
    const planned: Planned[] = [{ id: 'p1', day: '2026-12-01', workout: SIX_BY_THREE }];
    // Two runs that day: the one nearer the planned distance lapped otherwise, the other lapped once a step.
    const est = estimate(SIX_BY_THREE, anchors).metres;
    const runs = [
      { id: 'near', day: '2026-12-01', distance: est, duration: 3000, laps: 9 },
      { id: 'lapped', day: '2026-12-01', distance: est + 2500, duration: 3200, laps: 14 },
    ];
    expect(matchRuns(planned, runs, anchors).get('p1')?.id).toBe('lapped');
    // Laps not known: the nearest in distance, as before.
    expect(matchRuns(planned, runs.map(({ laps: _laps, ...r }) => r), anchors).get('p1')?.id).toBe('near');
  });
});
