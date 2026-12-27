import { describe, expect, it } from 'vitest';
import type { DataFolder } from '@isostride/core/fs';
import {
  EMPTY_PLAN, anchorsOf, appliedWithin, applyPlan, complianceOf, copyPlanned, courseProblems, estimate, expand, fromCourse, matchRuns, movePlanned,
  parsePlanFile, readPlan, removePlanned, removePlan, removeWorkout, savePlan, saveWorkout, shareOfHr, startForEnd, sumOf, toCourse, totalsOf, unapplyPlan, updatePlanned, writePlan,
  hrOfShare, hrSpeedOf, planNow, movePlanWorkout, addPlanned, mondayOfDay, dayAfter, daysBetween, plannedOn,
  appliedProgress, hrSpeedSeries, loadJump, nextRace, nearestApplied, planAgainstCalendar, planChanges, planFromCalendar, updateApplied, copyPlanWeek,
  type Anchors, type PlanFile, type TrainingPlan, type Workout,
} from '@isostride/core/plan';
import { planForecast } from '@isostride/core/planner';
import { EASY_COURSE, THRESHOLD_COURSE } from '../support/corosPlan';

/**
 * The training planner (need "Training planner"): a workout as COROS's course and back, what it comes to before
 * it is run, the calendar's planned workouts moved, copied and matched with the runs of their day, plans applied
 * from a Monday, and the planner's file read and written.
 */

const A: Anchors = anchorsOf({ restHr: 50, maxHr: 190, lthr: 170, thresholdPace: 240, thresholdPower: 300, zones: { heartRate: [114, 133, 152, 171], speed: [310, 274, 254, 238] } }, { load: 'rtss', sex: 'male' });
const threshold = fromCourse(THRESHOLD_COURSE, 'w1');
const easy = fromCourse(EASY_COURSE, 'w2');

const memFolder = (): DataFolder & { files: Map<string, string> } => {
  const files = new Map<string, string>();
  return {
    name: 'mem', files,
    list: async () => [], readBytes: async () => new Uint8Array(), remove: async (p) => { files.delete(p); },
    readText: async (p) => files.get(p) ?? null, writeText: async (p, t) => { files.set(p, t); }, writeBytes: async () => {},
  };
};

describe('A workout as COROS’s course', () => {
  it('Steps, repeats, targets and intensities go to COROS and come back the same', () => {
    expect(threshold.sport).toBe('run');
    expect(threshold.sections).toHaveLength(3);
    expect(threshold.sections[1]).toEqual({ repeat: 3, steps: [
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'pace', range: [240, 246] } },
      { kind: 'recovery', target: 'time', value: 120, intensity: { metric: 'hr', zone: 1 } },
    ] });
    expect(threshold.sections[2]).toEqual({ kind: 'cooldown', target: 'distance', value: 1500, intensity: { metric: 'hr', percent: [70, 80] } });
    expect(toCourse(threshold)).toEqual(THRESHOLD_COURSE);
    expect(sumOf(fromCourse(toCourse(threshold), 'other'))).toBe(sumOf(threshold));
    expect(sumOf({ ...threshold, name: 'Changed' })).not.toBe(sumOf(threshold));
    // A range given high first is kept low first; an open step keeps no value; a trail run is sport 5.
    const back = fromCourse({ courseName: 'T', courseDescription: '', sportType: 5, sections: [{ sectionType: 2, targetType: 4, targetValue: 0, intensityType: 4, intensityValueStart: 300, intensityValueEnd: 250 }] }, 'x');
    expect(back).toMatchObject({ sport: 'trail', sections: [{ kind: 'run', target: 'open', intensity: { metric: 'power', range: [250, 300] } }] });
    expect(toCourse(back).sections[0]).not.toHaveProperty('targetValue');
    // A course of another sport keeps no steps; a workout without a description sends its name.
    expect(fromCourse({ courseName: 'Core', courseDescription: '', sportType: 4, sections: [{ sectionType: 2, targetType: 2, targetValue: 60 }] }, 's').sections).toEqual([]);
    expect(toCourse({ ...easy, description: ' ' }).courseDescription).toBe('Easy 6 km');
  });

  it('What COROS would refuse is named, step by step', () => {
    expect(courseProblems(threshold)).toEqual([]);
    expect(courseProblems({ ...easy, sport: 'strength' })).toEqual([{ key: 'sport', step: 0 }]);
    expect(courseProblems({ ...easy, sections: [] })).toEqual([{ key: 'empty', step: 0 }]);
    const bad: Workout = { ...easy, sections: [
      { kind: 'run', target: 'climb', value: 100 },
      { kind: 'run', target: 'distance', intensity: { metric: 'effort', zone: 2 } },
      { kind: 'run', target: 'time', value: 60, intensity: { metric: 'power', zone: 3 } },
      { repeat: 25, steps: [{ kind: 'warmup', target: 'time', value: 60, intensity: { metric: 'hr', percent: [90, 130] } }] },
      { kind: 'run', target: 'time', value: 60, intensity: { metric: 'pace', range: [100, 200] } },
      { kind: 'run', target: 'time', value: 60, intensity: { metric: 'hr', zone: 7 } },
    ] };
    expect(courseProblems(bad).map((p) => `${p.key}@${p.step}`)).toEqual(['target@1', 'value@2', 'metric@2', 'format@3', 'repeat@4', 'repeatSteps@4', 'percent@4', 'range@5', 'zone@6']);
    expect(courseProblems({ ...easy, sport: 'trail', sections: [{ kind: 'run', target: 'time', value: 60 }] })).toEqual([{ key: 'target', step: 1 }]);
  });
});

describe('What a planned workout comes to', () => {
  it('Time from distance, distance from time, by the pace its intensity asks for', () => {
    const e = estimate(threshold, A);
    // 2 km at 5:40, 3×(10 min at 4:03 + 2 min easy), 1.5 km at 70–80 % LTHR.
    expect(e.seconds).toBeGreaterThan(55 * 60);
    expect(e.seconds).toBeLessThan(65 * 60);
    expect(e.metres).toBeGreaterThan(11_000);
    expect(e.metres).toBeLessThan(13_000);
    expect(e.load).toBeGreaterThan(50);
    expect(expand(threshold)).toHaveLength(8);
    expect(estimate(easy, A).seconds).toBeCloseTo(6 * 325, 0);
    // The heart rate stands for a share of the threshold speed, and back.
    expect(shareOfHr(170, A)).toBeCloseTo(1);
    expect(hrOfShare(1, A)).toBeCloseTo(170);
    // An open step counts nothing; a sport without steps its minutes.
    expect(estimate({ ...easy, sections: [{ kind: 'run', target: 'open' }] }, A)).toMatchObject({ seconds: 0, open: 1 });
    expect(estimate({ ...easy, sport: 'strength', sections: [], minutes: 30 }, A)).toMatchObject({ seconds: 1800, metres: 0 });
    // A climb of trail running is run on a grade.
    expect(estimate({ ...easy, sport: 'trail', sections: [{ kind: 'run', target: 'climb', value: 100 }] }, A).metres).toBe(1000);
    // COROS's figures for a workout whose steps it did not give.
    expect(estimate({ ...easy, sections: [], coros: { sum: 'x', seconds: 1800, metres: 5000 } }, A)).toMatchObject({ seconds: 1800, metres: 5000 });
  });

  it('Each load model of Settings, the zones and percent of each metric, and the values not known', () => {
    const steps: Workout = { ...easy, sections: [
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'pace', zone: 3 } },
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'pace', percent: [95, 105] } },
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'hr', zone: 5 } },
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'hr', range: [150, 160] } },
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'power', range: [290, 310] } },
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'power', zone: 1 } },
      { kind: 'run', target: 'time', value: 600, intensity: { metric: 'power', percent: [90, 100] } },
    ] };
    for (const load of ['rtss', 'powerTss', 'trimpBanister', 'trimpEdwards'] as const) expect(estimate(steps, { ...A, load }).load).toBeGreaterThan(0);
    expect(estimate(steps, { ...A, load: 'trimpBanister', sex: 'female' }).load).toBeGreaterThan(0);
    expect(estimate(steps, { ...A, load: 'trimpBanister', maxHr: 40 }).load).toBe(0);
    // Without zones the zones are COROS-like shares of the thresholds.
    const bare = { ...A, zones: {}, thresholdPower: null };
    expect(estimate(steps, bare).seconds).toBe(4200);
    const anchors = anchorsOf({ restHr: 60, maxHr: null, lthr: null, thresholdPace: null, thresholdPower: null, zones: {} }, { load: 'rtss', sex: 'male', runPace: 330 });
    expect(anchors).toMatchObject({ maxHr: 190, lthr: 171, thresholdPace: 290 });
    expect(anchorsOf({ restHr: 60, maxHr: null, lthr: null, thresholdPace: null, thresholdPower: null, zones: {} }, { load: 'rtss', sex: 'male' }).thresholdPace).toBe(300);
  });

  it('The pace at a heart rate from the runner’s own runs', () => {
    // Ten runs from 130 to 175 bpm, each 1 + 0.015 m/s a beat; a walk and a run without heart rate left out.
    const runs = [...Array.from({ length: 10 }, (_, i) => ({ avgHeartRate: 130 + i * 5, avgSpeed: 1 + 0.015 * (130 + i * 5) })), { avgHeartRate: 90, avgSpeed: 1.4 }, { avgHeartRate: null, avgSpeed: 3 }];
    const fit = hrSpeedOf(runs, 170)!;
    expect(fit.runs).toBe(10);
    expect(fit.b).toBeCloseTo(0.015);
    expect(fit.a).toBeCloseTo(1);
    expect(hrSpeedOf(runs.slice(0, 7), 170)).toBeNull();
    expect(hrSpeedOf(runs.map((r) => ({ ...r, avgSpeed: 3 })), 170)).toBeNull();
    expect(hrSpeedOf(runs.map((r) => ({ ...r, avgHeartRate: 150 + (r.avgHeartRate ?? 0) / 100 })), 170)).toBeNull();
    // A step held at 168–172 bpm runs at the runner's 3.55 m/s, not at the threshold the rule gives.
    const own = anchorsOf({ restHr: 50, maxHr: 190, lthr: 170, thresholdPace: 240, thresholdPower: null, zones: {} }, { load: 'trimpBanister', sex: 'male', runs });
    expect(own.hrSpeed).not.toBeNull();
    expect(shareOfHr(170, own)).toBeCloseTo(3.55 * 0.24);
    expect(hrOfShare(shareOfHr(160, own), own)).toBeCloseTo(160);
    const step: Workout = { ...easy, sections: [{ kind: 'run', target: 'time', value: 600, intensity: { metric: 'hr', range: [168, 172] } }] };
    expect(estimate(step, own).metres).toBeCloseTo(2130, 0);
    expect(estimate(step, { ...own, hrSpeed: null }).metres).toBeCloseTo(2500, 0);
  });

  it('Fitness, fatigue and form ahead as the plan has them', () => {
    const runs = Array.from({ length: 56 }, (_, i) => ({ startTime: new Date(`${dayAfter('2026-10-15', i)}T08:00:00`).toISOString(), load: 50 }));
    const P = { fitnessDays: 42, fatigueDays: 7 };
    const none = planForecast(runs, [], A, P, '2026-12-09');
    expect(none.end).toBeNull();
    expect(none.today?.date).toBe('2026-12-09');
    // A hard week planned, then two days of rest and a short session: fitness up by the week's end, the form highest after the rest.
    let file = EMPTY_PLAN;
    for (let i = 1; i <= 7; i++) file = addPlanned(file, dayAfter('2026-12-09', i), threshold).file;
    file = addPlanned(file, '2026-12-19', { ...easy, sport: 'strength', sections: [], minutes: 1 }).file;
    const f = planForecast(runs, file.schedule, A, P, '2026-12-09');
    expect(f.end?.date).toBe('2026-12-20');
    expect(f.days.find((d) => d.date === '2026-12-16')!.fitness).toBeGreaterThan(f.today!.fitness);
    expect(f.peak!.date > '2026-12-16').toBe(true);
    // The past planned is not counted again: only the runs are.
    expect(planForecast(runs, addPlanned(EMPTY_PLAN, '2026-12-01', threshold).file.schedule, A, P, '2026-12-09').end).toBeNull();
    // A race day after the last day planned: the series reaches it, its form that of its morning, the highest form up to it.
    const raced = planForecast(runs, file.schedule, A, P, '2026-12-09', '2026-12-27');
    expect(raced.days.at(-1)?.date).toBe('2026-12-27');
    expect(raced.race?.date).toBe('2026-12-27');
    expect(raced.race!.form).toBeCloseTo(raced.days.at(-2)!.fitness - raced.days.at(-2)!.fatigue, 0);
    expect(raced.end?.date).toBe('2026-12-20');
    expect(raced.peak!.date <= '2026-12-27').toBe(true);
    // A race day within the plan: the highest form looked for up to it only.
    const early = planForecast(runs, file.schedule, A, P, '2026-12-09', '2026-12-12');
    expect(early.race?.date).toBe('2026-12-12');
    expect(early.peak!.date <= '2026-12-12').toBe(true);
    expect(planForecast(runs, file.schedule, A, P, '2026-12-09', '2026-12-01').race).toBeNull();
  });

  it('The pace at a heart rate month by month', () => {
    // Runs every 3 days from 1 September, 130–175 bpm, the runner 0.1 m/s faster at a heart rate from November on.
    const runs = Array.from({ length: 34 }, (_, i) => {
      const day = dayAfter('2026-09-01', i * 3);
      const hr = 130 + (i % 10) * 5;
      return { startTime: `${day}T08:00:00`, avgHeartRate: hr, avgSpeed: 1 + 0.015 * hr + (day >= '2026-11-01' ? 0.1 : 0) };
    });
    const pts = hrSpeedSeries(runs, 150, () => 170, '2026-12-09');
    // August has no run; September's 10 runs tell it; then October, November and today.
    expect(pts.map((p) => p.day)).toEqual(['2026-09-30', '2026-10-31', '2026-11-30', '2026-12-09']);
    expect(pts[0].speed).toBeCloseTo(3.25);
    // October's window has none of the faster runs; November's some of them, today's more.
    expect(pts[1].speed).toBeCloseTo(3.25);
    expect(pts[2].speed).toBeGreaterThan(pts[1].speed + 0.02);
    expect(pts[3].speed).toBeGreaterThan(pts[2].speed);
    expect(pts[1].runs).toBeGreaterThanOrEqual(8);
    expect(hrSpeedSeries([], 150, () => 170, '2026-12-09')).toEqual([]);
  });
});

describe('The planner’s calendar', () => {
  const file: PlanFile = { ...EMPTY_PLAN, library: [easy, threshold] };

  it('A workout put on a day, moved, copied, changed and removed', () => {
    const { file: f1, planned } = addPlanned(file, '2026-12-10', threshold);
    expect(planned.workout.id).not.toBe(threshold.id);
    expect(plannedOn(f1, '2026-12-10')).toHaveLength(1);
    const f2 = movePlanned(f1, planned.id, '2026-12-11');
    expect(plannedOn(f2, '2026-12-11')[0].id).toBe(planned.id);
    const f3 = copyPlanned(f2, planned.id, '2026-12-12');
    expect(f3.schedule.map((p) => p.day)).toEqual(['2026-12-11', '2026-12-12']);
    expect(copyPlanned(f3, 'none', '2026-12-13')).toBe(f3);
    const f4 = updatePlanned(f3, planned.id, { workout: { ...planned.workout, name: 'Changed' } });
    expect(f4.schedule[0].workout.name).toBe('Changed');
    expect(f4.library[1].name).toBe(threshold.name);
    expect(removePlanned(f4, planned.id).schedule).toHaveLength(1);
  });

  it('The library and the plans saved and removed', () => {
    const changed = saveWorkout(file, { ...easy, name: 'Easier' });
    expect(changed.library.map((w) => w.name)).toEqual(['Easier', threshold.name]);
    expect(saveWorkout(file, { ...easy, id: 'new' }).library).toHaveLength(3);
    expect(removeWorkout(file, easy.id).library).toEqual([threshold]);
    const plan: TrainingPlan = { id: 'p', name: 'P', overview: '', weeks: 2, phases: [], days: [] };
    expect(savePlan(savePlan(file, plan), { ...plan, name: 'Q' }).plans).toEqual([{ ...plan, name: 'Q' }]);
    expect(removePlan(savePlan(file, plan), 'p').plans).toEqual([]);
  });

  it('A plan applied from a Monday, and taken off from a day on', () => {
    const plan: TrainingPlan = { id: 'p', name: '10K', overview: '', weeks: 2, phases: [{ phase: 'base', weeks: 2 }], days: [{ day: 1, workouts: [threshold] }, { day: 9, workouts: [easy, easy] }] };
    expect(applyPlan(file, 'none', '2026-12-07').applied).toBeNull();
    // Applied from a Wednesday: from the Monday of its week.
    const { file: f, applied } = applyPlan(savePlan(file, plan), 'p', '2026-12-09');
    expect(applied?.start).toBe('2026-12-07');
    expect(f.schedule.map((p) => [p.day, p.workout.name, p.applied])).toEqual([
      ['2026-12-08', threshold.name, applied!.id], ['2026-12-16', easy.name, applied!.id], ['2026-12-16', easy.name, applied!.id],
    ]);
    const off = unapplyPlan(f, applied!.id, '2026-12-10');
    expect(off.schedule.map((p) => p.day)).toEqual(['2026-12-08']);
    expect(off.applied).toHaveLength(1);
    expect(unapplyPlan(f, applied!.id, '2026-12-01').applied).toEqual([]);
    // Weeks a plan is on already: told, so that applying another there replaces it rather than doubling it.
    expect(appliedWithin(f, '2026-12-14', 2)).toEqual([applied]);
    expect(appliedWithin(f, '2026-12-21', 4)).toEqual([]);
    expect(appliedWithin(off, '2026-12-14', 2)).toEqual([]);
    // Applied to end in the week of a race: the race day kept, the next one told.
    const { file: raced, applied: toRace } = applyPlan(savePlan(file, plan), 'p', startForEnd('2026-12-20', 2), '2026-12-20');
    expect(toRace?.race).toBe('2026-12-20');
    expect(nextRace(raced, '2026-12-09')).toBe('2026-12-20');
    expect(nextRace(raced, '2026-12-21')).toBeNull();
    expect(nextRace(f, '2026-12-09')).toBeNull();
    // A day's workout dragged in the plan's grid: moved, copied (a copy of its own), not beyond the plan's weeks.
    const moved = movePlanWorkout(plan, 1, 0, 3, false);
    expect(moved.days.map((d) => [d.day, d.workouts.length])).toEqual([[3, 1], [9, 2]]);
    const copied = movePlanWorkout(plan, 9, 1, 1, true);
    expect(copied.days.map((d) => [d.day, d.workouts.length])).toEqual([[1, 2], [9, 2]]);
    expect(copied.days[0].workouts[1].id).not.toBe(easy.id);
    expect(movePlanWorkout(plan, 1, 0, 14, false)).toBe(plan);
    expect(movePlanWorkout(plan, 1, 5, 3, false)).toBe(plan);
    // A plan of 8 weeks ending in the week of a race on Sunday 14 March 2027.
    expect(startForEnd('2027-03-14', 8)).toBe('2027-01-18');
    expect(mondayOfDay('2027-03-14')).toBe('2027-03-08');
    expect(daysBetween('2026-12-07', dayAfter('2026-12-07', 10))).toBe(10);
  });

  it('Planned workouts matched with the runs of their day: the plan against what was run', () => {
    const { file: f1, planned: long } = addPlanned(file, '2026-12-10', threshold);
    const { file: f2, planned: short } = addPlanned(f1, '2026-12-10', easy);
    const { file: f3, planned: other } = addPlanned(f2, '2026-12-10', { ...easy, sport: 'strength', sections: [], minutes: 20 });
    const runs = [{ id: 'r1', day: '2026-12-10', distance: 6100, duration: 1900 }, { id: 'r2', day: '2026-12-10', distance: 12_000, duration: 3500 }];
    const m = matchRuns(f3.schedule, runs, A);
    expect(m.get(long.id)?.id).toBe('r2');
    expect(m.get(short.id)?.id).toBe('r1');
    expect(m.has(other.id)).toBe(false);
    const est = estimate(threshold, A);
    expect(complianceOf(long, est, runs[1], '2026-12-11').status).toBe('done');
    expect(complianceOf(long, est, runs[0], '2026-12-11').status).toBe('under');
    expect(complianceOf(long, est, { ...runs[1], distance: 20_000 }, '2026-12-11').status).toBe('over');
    expect(complianceOf(long, est, null, '2026-12-11').status).toBe('missed');
    expect(complianceOf(long, est, null, '2026-12-10').status).toBe('today');
    expect(complianceOf(long, est, null, '2026-12-01').status).toBe('upcoming');
    expect(complianceOf(other, estimate(other.workout, A), null, '2026-12-11')).toEqual({ status: 'past', ratio: null });
    expect(complianceOf(other, estimate(other.workout, A), null, '2026-12-10').status).toBe('today');
    expect(complianceOf(other, estimate(other.workout, A), null, '2026-12-01').status).toBe('upcoming');
    expect(complianceOf({ ...long, workout: { ...easy, sections: [{ kind: 'run', target: 'open' }] } }, { seconds: 0, metres: 0, load: 0, open: 1 }, runs[0], '2026-12-11').ratio).toBeNull();
    const totals = totalsOf(f3.schedule, A);
    expect(totals.count).toBe(3);
    expect(totals.metres).toBeCloseTo(est.metres + estimate(easy, A).metres);
  });

  it('A plan applied as it went, week by week, and a week’s load jumping', () => {
    const plan: TrainingPlan = { id: 'p', name: '10K', overview: '', weeks: 3, phases: [], days: [{ day: 1, workouts: [threshold] }, { day: 3, workouts: [easy] }, { day: 5, workouts: [{ ...easy, sport: 'strength', sections: [], minutes: 30 }] }, { day: 8, workouts: [threshold] }, { day: 10, workouts: [easy] }, { day: 15, workouts: [easy] }] };
    const { file: f, applied } = applyPlan(savePlan(file, plan), 'p', '2026-11-30');
    // Week 1: the threshold run done short, the easy one as planned; week 2: the threshold missed, the easy one today, not run yet.
    const runs = [{ id: 'r1', day: '2026-12-01', distance: 5000, duration: 1500 }, { id: 'r2', day: '2026-12-03', distance: estimate(easy, A).metres, duration: 2400 }];
    const weeks = appliedProgress(f, applied!.id, runs, A, '2026-12-09');
    expect(weeks.map((w) => [w.week, w.start, w.due, w.done, w.under, w.over, w.missed])).toEqual([[1, '2026-11-30', 2, 1, 1, 0, 0], [2, '2026-12-07', 1, 0, 0, 0, 1]]);
    expect(weeks[0].planned).toBeCloseTo(estimate(threshold, A).metres + estimate(easy, A).metres);
    expect(weeks[0].run).toBe(5000 + estimate(easy, A).metres);
    expect(appliedProgress(f, applied!.id, runs, A, '2026-11-29')).toEqual([]);
    expect(appliedProgress(f, 'none', runs, A, '2026-12-09')).toEqual([]);
    // Where it stands today, for the side menu: 3 due, 2 run (one short), the next workout tomorrow's easy run.
    const now = planNow(f, runs, A, '2026-12-09');
    expect(now.applied).toEqual({ name: '10K', due: 3, run: 2 });
    expect([now.next?.day, now.next?.workout.name]).toEqual(['2026-12-10', easy.name]);
    // After the plan's 3 weeks none runs; before it, the next is its first day.
    expect(planNow(f, runs, A, '2026-12-21')).toEqual({ applied: null, next: null });
    expect(planNow(f, [], A, '2026-11-20')).toMatchObject({ applied: null, next: { day: '2026-12-01' } });
    // A week 45 % over the mean of the 4 before is a jump; 25 % over is not; without a week of load before, none.
    expect(loadJump([100, 100, 100, 100, 145], 4)).toBeCloseTo(0.45);
    expect(loadJump([100, 100, 100, 100, 125], 4)).toBeNull();
    expect(loadJump([0, 0, 100], 2)).toBeNull();
    expect(loadJump([100, 200], 1)).toBeCloseTo(1);
    expect(loadJump([100], 0)).toBeNull();
    // Only the 4 weeks before count.
    expect(loadJump([1000, 100, 100, 100, 100, 140], 5)).toBeCloseTo(0.4);
  });

  it('A plan changed while it is on the calendar: the calendar brought to it from today, or it to the calendar', () => {
    const tempo: Workout = { ...threshold, id: 'w3', name: 'Tempo' };
    const plan: TrainingPlan = { id: 'p', name: '10K', overview: '', weeks: 2, phases: [], days: [{ day: 1, workouts: [threshold] }, { day: 8, workouts: [threshold] }, { day: 10, workouts: [easy] }] };
    const { file: f, applied } = applyPlan(savePlan(file, plan), 'p', '2026-11-30');
    const today = '2026-12-03';
    const days = (x: PlanFile) => x.schedule.map((p) => [p.day, p.workout.name]);
    const kept = (x: PlanFile, day: string) => x.schedule.find((p) => p.day === day)!;
    // As applied, the two are one: nothing to bring, and bringing it changes nothing.
    expect(planChanges(f, plan, applied!, today)).toEqual([]);
    expect(updateApplied(f, applied!.id, today)).toEqual(f);
    // Changed: the day gone by, a workout of Tuesday week 2, the easy run moved to Saturday, one added on Sunday.
    const changed: TrainingPlan = { ...plan, days: [{ day: 1, workouts: [easy] }, { day: 8, workouts: [tempo] }, { day: 12, workouts: [easy] }, { day: 13, workouts: [tempo] }] };
    const onCoros = { ...f, schedule: f.schedule.map((p) => (p.day === '2026-12-08' ? { ...p, workout: { ...p.workout, coros: { sum: sumOf(p.workout), idInPlan: '7' } } } : p)) };
    expect(planChanges(onCoros, changed, applied!, today)).toEqual(['2026-12-08', '2026-12-10', '2026-12-12', '2026-12-13']);
    const next = updateApplied(savePlan(onCoros, changed), applied!.id, today);
    expect(days(next)).toEqual([['2026-12-01', threshold.name], ['2026-12-08', 'Tempo'], ['2026-12-12', easy.name], ['2026-12-13', 'Tempo']]);
    // The changed one keeps its entry and its place on COROS, the moved one its entry; the added one is of the application.
    expect(kept(next, '2026-12-08')).toMatchObject({ id: kept(f, '2026-12-08').id, workout: { coros: { idInPlan: '7' } } });
    expect(kept(next, '2026-12-12').id).toBe(kept(f, '2026-12-10').id);
    expect(kept(next, '2026-12-13').applied).toBe(applied!.id);
    expect(planChanges(next, changed, applied!, today)).toEqual([]);
    // A workout taken off the plan leaves the calendar; one of the runner's own on that day stays.
    const own = addPlanned(f, '2026-12-08', tempo).file;
    expect(days(updateApplied(savePlan(own, { ...plan, days: plan.days.slice(0, 1) }), applied!.id, today))).toEqual([['2026-12-01', threshold.name], ['2026-12-08', 'Tempo']]);
    // The other way: a day moved in the Log past the plan's end is the plan's, which is longer; the days gone by stay.
    const moved = movePlanned(f, kept(f, '2026-12-10').id, '2026-12-15');
    expect(planAgainstCalendar(moved, plan, applied!).get(15)).toMatchObject([{ index: null, same: false }]);
    const taken = planFromCalendar(moved, plan, applied!, today);
    expect([taken.weeks, taken.days.map((d) => d.day)]).toEqual([3, [1, 8, 15]]);
    expect(planChanges(moved, taken, applied!, today)).toEqual([]);
    expect(updateApplied(f, 'none', today)).toBe(f);
  });

  it('A week of a plan copied over others, whole, each with copies of its own', () => {
    const plan: TrainingPlan = { id: 'p', name: '', overview: '', weeks: 4, phases: [], days: [{ day: 1, workouts: [threshold, easy] }, { day: 9, workouts: [easy] }, { day: 14, workouts: [easy] }] };
    const next = copyPlanWeek(plan, 0, [1, 3, 3, 0, 9]);
    expect(next.days.map((d) => [d.day, d.workouts.map((w) => w.name)])).toEqual([[1, [threshold.name, easy.name]], [8, [threshold.name, easy.name]], [14, [easy.name]], [22, [threshold.name, easy.name]]]);
    expect(new Set(next.days.flatMap((d) => d.workouts.map((w) => w.id))).size).toBe(6);
    // Backwards too; an empty week empties the others; nowhere to copy to, the plan as it was.
    expect(copyPlanWeek(plan, 2, [0]).days.map((d) => d.day)).toEqual([0, 9, 14]);
    expect(copyPlanWeek(plan, 3, [0, 1, 2]).days).toEqual([]);
    expect(copyPlanWeek(plan, 0, [0, 9])).toBe(plan);
  });

  it('The plan a runner wants to see today: the one running, else the next, else the last', () => {
    const plan = (id: string): TrainingPlan => ({ id, name: id, overview: '', weeks: 2, phases: [], days: [{ day: 0, workouts: [easy] }] });
    let f = savePlan(savePlan(savePlan(file, plan('a')), plan('b')), plan('c'));
    expect(nearestApplied(f, '2026-12-01')).toBeNull();
    f = applyPlan(applyPlan(f, 'a', '2026-11-02').file, 'b', '2026-11-30').file;
    f = applyPlan(f, 'c', '2027-01-04').file;
    const shown = (today: string) => nearestApplied(f, today)?.plan;
    expect([shown('2026-10-01'), shown('2026-11-15'), shown('2026-11-20'), shown('2026-12-13'), shown('2026-12-20'), shown('2027-03-01')]).toEqual(['a', 'a', 'b', 'b', 'c', 'c']);
    expect(nearestApplied(f, '2026-12-01', 'a')?.start).toBe('2026-11-02');
    // A plan deleted is not one to open.
    expect(nearestApplied(removePlan(f, 'b'), '2026-12-01')?.plan).toBe('c');
  });
});

describe('The planner’s file', () => {
  it('Read and written; what does not read as the planner’s is left out', async () => {
    const folder = memFolder();
    expect(await readPlan(folder)).toEqual(EMPTY_PLAN);
    const { file } = addPlanned({ ...EMPTY_PLAN, library: [threshold] }, '2026-12-10', threshold);
    const withPlan = savePlan(file, { id: 'p', name: 'P', overview: 'o', weeks: 2, phases: [{ phase: 'build', weeks: 2 }], days: [{ day: 3, workouts: [easy] }], coros: { planId: '9', sum: 's', start: '2026-12-07', status: 'In progress' } });
    const full: PlanFile = { ...withPlan, applied: [{ id: 'a', plan: 'p', start: '2026-12-07', race: '2026-12-20' }], schedule: [{ ...withPlan.schedule[0], applied: 'a' }], imported: '2026-12-08T10:00:00Z' };
    full.library[0] = { ...threshold, coros: { workoutId: '1', sum: 'x', seconds: 60, metres: 100, load: 5, date: '2026-12-10', idInPlan: '28', planId: '3' } };
    await writePlan(folder, full);
    expect(await readPlan(folder)).toEqual(full);
    expect(parsePlanFile(null)).toEqual(EMPTY_PLAN);
    const odd = parsePlanFile({
      library: [{ id: 'a', sport: 'swim', minutes: 30, sections: [{ kind: 'run', target: 'time', value: 60, intensity: { metric: 'hr' } }, { kind: 'jump' }, { repeat: 2, steps: [{ kind: 'run', target: 'distance', value: 400, intensity: { metric: 'pace', percent: [90, 95] } }, 3] }, { kind: 'run', target: 'open', value: 5, intensity: { metric: 'power', range: [1, 2] } }] }, { name: 'no id' }, 7],
      schedule: [{ id: 'x', day: 'tomorrow', workout: { id: 'w' } }, { id: 'y', day: '2026-12-10', workout: null }],
      plans: [{ id: 'q', weeks: 99, phases: [{ phase: 'base', weeks: 0 }, { phase: 'nap', weeks: 1 }], days: [{ day: 400, workouts: [{ id: 'w' }] }, { day: 1, workouts: [] }, 'x'], coros: { planId: 1 } }, {}],
      applied: [{ id: 'a', plan: 'p', start: 'x' }],
      imported: 5,
    });
    expect(odd.library).toEqual([{ id: 'a', name: '', description: '', sport: 'swim', minutes: 30, sections: [
      { kind: 'run', target: 'time', value: 60 }, { repeat: 2, steps: [{ kind: 'run', target: 'distance', value: 400, intensity: { metric: 'pace', percent: [90, 95] } }] }, { kind: 'run', target: 'open', intensity: { metric: 'power', range: [1, 2] } },
    ] }]);
    expect(odd.schedule).toEqual([]);
    expect(odd.plans).toEqual([{ id: 'q', name: '', overview: '', weeks: 52, phases: [], days: [] }]);
    expect(odd.applied).toEqual([]);
    expect(odd.imported).toBeUndefined();
  });
});
