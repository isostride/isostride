import { describe, expect, it } from 'vitest';
import {
  clockSeconds, idIn, importFromCoros, nextCursor, takeTheirs, periodization, planProblems, planSum, readCourses, readPlanDetails, readPlanLibrary, readSchedule, readWorkoutLibrary,
  sendPlan, sendPlanned, sendWorkout, waitingForCoros, type CallTool,
} from '@isostride/core/coros';
import { EMPTY_PLAN, addPlanned, fromCourse, movePlanned, sumOf, type PlanFile, type TrainingPlan } from '@isostride/core/plan';
import { EASY_COURSE, LIBRARY_PLAN_DETAILS, PLAN_DETAILS, PLAN_LIBRARY, SCHEDULE, SCHEDULED_DETAILS, THRESHOLD_COURSE, WORKOUT_DETAILS, WORKOUT_LIBRARY } from '../support/corosPlan';

/**
 * The planner with COROS through its MCP server, both ways (need "Training planner": import and export
 * through COROS's MCP server): the text of its tools read as COROS wrote it on 8 Dec 2026 (workouts and ids
 * made up), the import merged with what was changed here, and the export of a workout, a day and a plan.
 */

const TODAY = '2026-12-08';

/** COROS's MCP server, its answers by tool, each call kept. */
function fakeCoros(answers: Record<string, string | ((args: Record<string, unknown>) => string)>, errors: Record<string, string> = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const call: CallTool = async (name, args) => {
    calls.push({ name, args });
    if (errors[name]) return { text: errors[name], isError: true };
    const a = answers[name];
    return { text: typeof a === 'function' ? a(args) : a ?? '', isError: false };
  };
  return { call, calls };
}

const COROS = {
  queryTrainingSchedule: (a: Record<string, unknown>) => (a.startDate === '20261110' ? SCHEDULE : '"Training Schedule\\n=====\\n"'),
  queryScheduledWorkoutDetails: SCHEDULED_DETAILS,
  queryTrainingPlanDetails: (a: Record<string, unknown>) => (a.planId === '900000000000000002' ? LIBRARY_PLAN_DETAILS : PLAN_DETAILS),
  queryWorkoutLibrary: WORKOUT_LIBRARY,
  queryWorkoutDetails: (a: Record<string, unknown>) => (a.workoutId === '900000000000000010' ? WORKOUT_DETAILS : '"Workout Detail\\nEditable via MCP: no"'),
  queryTrainingPlanLibrary: PLAN_LIBRARY,
};

describe('The planner’s answers of COROS read out of their text', () => {
  it('The schedule, the courses, the libraries, a plan’s details and the ids of a creation', () => {
    expect(readSchedule(SCHEDULE)).toEqual([
      { date: '2026-12-09', name: 'Easy 6 km', planId: '900000000000000001', idInPlan: '51', metres: 6000, seconds: 1950, load: 49 },
      { date: '2026-12-10', name: 'Threshold 3×10 min', planId: null, idInPlan: '28', metres: 11760, seconds: 3350, load: 137 },
    ]);
    expect(readCourses(SCHEDULED_DETAILS)).toEqual([{ date: null, dayNo: null, status: null, course: THRESHOLD_COURSE }]);
    expect(readCourses(PLAN_DETAILS)).toEqual([{ date: '2026-12-09', dayNo: 7, status: 'Not started', course: { dayNo: 7, ...EASY_COURSE } }]);
    expect(readCourses('Course JSON: {"broken": ')).toEqual([]);
    expect(readCourses('Course JSON: {"courseName": "a \\"}\\" b", x}')).toEqual([]);
    expect(readWorkoutLibrary(WORKOUT_LIBRARY)).toEqual([
      { workoutId: '900000000000000010', name: 'Threshold 3×10 min', sport: 'Running', metres: 11760, seconds: 3350, load: 137, overview: 'Warm up 2 km, 3×10 min at threshold.' },
      { workoutId: '900000000000000011', name: 'Core', sport: 'Strength', metres: null, seconds: 1800, load: 20, overview: 'Planks and bridges.' },
    ]);
    expect(readPlanLibrary(PLAN_LIBRARY).map((p) => [p.planId, p.status, p.role, p.start, p.weeks, p.editable])).toEqual([
      ['900000000000000001', 'In progress', 'execution', '2026-12-02', 9, false], ['900000000000000002', 'Not started', 'library', null, 9, false],
    ]);
    expect(readPlanDetails(PLAN_DETAILS)).toMatchObject({ name: 'Spring 10K', start: '2026-12-02', end: '2027-01-31', weeks: 9, editable: false, phases: [{ name: 'Base', weeks: 5 }, { name: 'Build', weeks: 4 }] });
    expect(clockSeconds('1:07:50')).toBe(4070);
    expect(clockSeconds('soon')).toBeNull();
    expect(idIn('Saved. Workout ID: 123456789012345678', 'Workout ID')).toBe('123456789012345678');
    expect(idIn('{"idInPlan": "52"}', 'idInPlan')).toBe('52');
    expect(idIn('nothing', 'Plan ID')).toBeNull();
    expect(nextCursor('hasMore=true, nextCursor: abc-1')).toBe('abc-1');
    expect(nextCursor('hasMore=false')).toBeNull();
  });
});

describe('Import from COROS', () => {
  it('The schedule, the library and the plans, each with its steps', async () => {
    const { call, calls } = fakeCoros(COROS);
    const { file, report } = await importFromCoros(EMPTY_PLAN, call, { today: TODAY });
    expect(report).toEqual({ scheduled: 2, library: 2, plans: 2, kept: 0, conflicts: [], removed: 0, stopped: null });
    expect(file.schedule.map((p) => [p.day, p.workout.name, p.workout.coros?.planId ?? null, p.workout.sections.length])).toEqual([
      ['2026-12-09', 'Easy 6 km', '900000000000000001', 1], ['2026-12-10', 'Threshold 3×10 min', null, 3],
    ]);
    expect(file.schedule[1].workout.coros).toMatchObject({ date: '2026-12-10', idInPlan: '28', seconds: 3350, metres: 11760, load: 137 });
    expect(file.library.map((w) => [w.name, w.sport, w.sections.length, w.description])).toEqual([
      ['Threshold 3×10 min', 'run', 3, THRESHOLD_COURSE.courseDescription], ['Core', 'strength', 0, 'Planks and bridges.'],
    ]);
    // The plan in progress on dates and its library's record, though of one name (they may differ); a rest day is no workout.
    expect(file.plans.map((p) => [p.coros?.planId, p.coros?.status])).toEqual([['900000000000000001', 'In progress'], ['900000000000000002', 'Not started']]);
    expect(file.plans[1]).toMatchObject({ name: 'Spring 10K', weeks: 9, phases: [{ phase: 'base', weeks: 5 }, { phase: 'build', weeks: 4 }], days: [{ day: 0 }] });
    expect(file.plans[1].days[0].workouts[0].coros).toBeUndefined();
    expect(file.imported).toBeTruthy();
    // The schedule read in windows of four weeks from four weeks back to 90 days ahead.
    expect(calls.filter((c) => c.name === 'queryTrainingSchedule').map((c) => c.args.startDate)).toEqual(['20261110', '20261208', '20270105', '20270202', '20270302']);
  });

  it('Again: what is changed here is kept, what COROS no longer has goes, what was sent is linked not doubled', async () => {
    const { file: first } = await importFromCoros(EMPTY_PLAN, fakeCoros(COROS).call, { today: TODAY });
    // Changed here: the threshold; a workout made here and sent on the 9th; one of COROS gone (dropped from the next schedule).
    const changed: PlanFile = { ...first, schedule: first.schedule.map((p) => (p.day === '2026-12-10' ? { ...p, workout: { ...p.workout, name: 'Mine now' } } : p)) };
    const gone: PlanFile = { ...changed, schedule: [...changed.schedule, { id: 'old', day: '2026-12-20', workout: { ...fromCourse(EASY_COURSE, 'o'), coros: { date: '2026-12-20', idInPlan: '7', sum: sumOf(fromCourse(EASY_COURSE, 'o')) } } }] };
    const withMine = addPlanned({ ...gone, schedule: gone.schedule.filter((p) => p.day !== '2026-12-09') }, '2026-12-09', fromCourse(EASY_COURSE, 'm')).file;
    const { file, report } = await importFromCoros(withMine, fakeCoros(COROS).call, { today: TODAY });
    expect(report).toMatchObject({ kept: 1, removed: 1 });
    expect(file.schedule.map((p) => [p.day, p.workout.name])).toEqual([['2026-12-09', 'Easy 6 km'], ['2026-12-10', 'Mine now']]);
    expect(file.schedule[0].workout.coros?.idInPlan).toBe('51');
    // A library workout and a plan changed here are kept too.
    const edited = { ...file, library: file.library.map((w, i) => (i === 0 ? { ...w, name: 'Edited' } : w)), plans: file.plans.map((p) => ({ ...p, name: 'Edited' })) };
    const again = await importFromCoros(edited, fakeCoros(COROS).call, { today: TODAY });
    expect(again.report.kept).toBe(4);
    expect(again.report.conflicts).toEqual([]);
    expect(again.file.library[0].name).toBe('Edited');
    expect(again.file.plans[0].name).toBe('Edited');
    // Changed on COROS too since they were last as one (their fingerprint then no longer COROS's): told, COROS's to take.
    const stale = <T extends { coros?: { sum: string } }>(x: T): T => ({ ...x, coros: { ...x.coros!, sum: 'then' } });
    const both = { ...edited, library: edited.library.map((w, i) => (i === 0 ? stale(w) : w)), plans: edited.plans.map((p, i) => (i === 1 ? stale(p) : p)), schedule: edited.schedule.map((p) => (p.day === '2026-12-10' ? { ...p, workout: stale(p.workout) } : p)) };
    const told = await importFromCoros(both, fakeCoros(COROS).call, { today: TODAY });
    expect(told.report.conflicts.map((c) => [c.kind, c.name])).toEqual([['scheduled', 'Mine now'], ['library', 'Edited'], ['plan', 'Edited']]);
    let taken = told.file;
    for (const c of told.report.conflicts) taken = takeTheirs(taken, c);
    expect(taken.schedule.find((p) => p.day === '2026-12-10')?.workout.name).toBe('Threshold 3×10 min');
    expect(taken.library[0]).toMatchObject({ id: both.library[0].id, name: 'Threshold 3×10 min' });
    expect(taken.plans[1]).toMatchObject({ id: both.plans[1].id, name: 'Spring 10K' });
    // Unchanged: replaced by COROS's, under the same ids.
    const same = await importFromCoros(file, fakeCoros(COROS).call, { today: TODAY });
    expect(same.file.library.map((w) => w.id)).toEqual(file.library.map((w) => w.id));
    expect(same.file.plans[0].id).toBe(file.plans[0].id);
  });

  it('Only the parts chosen are read: the calendar alone asks nothing of the library or the plans', async () => {
    const { file: first } = await importFromCoros(EMPTY_PLAN, fakeCoros(COROS).call, { today: TODAY });
    const { call, calls } = fakeCoros(COROS);
    const { file, report } = await importFromCoros({ ...first, schedule: [] }, call, { today: TODAY, parts: ['schedule'] });
    expect(report).toMatchObject({ scheduled: 2, library: 0, plans: 0 });
    expect(calls.some((c) => ['queryWorkoutLibrary', 'queryWorkoutDetails', 'queryTrainingPlanLibrary'].includes(c.name))).toBe(false);
    // What was not read stays as it was.
    expect(file.library).toEqual(first.library);
    expect(file.plans).toEqual(first.plans);
    // The library alone: the calendar left as it is, nothing of it removed.
    const lib = await importFromCoros(first, fakeCoros(COROS).call, { today: TODAY, parts: ['library'] });
    expect(lib.report).toMatchObject({ scheduled: 0, library: 2, plans: 0, removed: 0 });
    expect(lib.file.schedule).toEqual(first.schedule);
  });

  it('A refusal stops the reading and removes nothing', async () => {
    const { file: first } = await importFromCoros(EMPTY_PLAN, fakeCoros(COROS).call, { today: TODAY });
    const { file, report } = await importFromCoros(first, fakeCoros(COROS, { queryTrainingSchedule: 'Rate limited', queryWorkoutLibrary: 'Rate limited', queryTrainingPlanLibrary: 'Rate limited' }).call, { today: TODAY });
    expect(report.stopped).toBe('Rate limited');
    expect(report.removed).toBe(0);
    expect(file.schedule).toHaveLength(2);
  });
});

describe('Export to COROS', () => {
  const easy = fromCourse(EASY_COURSE, 'e');

  it('A planned workout onto its day: made, changed, moved; what cannot go named', async () => {
    let f = EMPTY_PLAN;
    const add = (day: string, w = easy) => { const r = addPlanned(f, day, w); f = r.file; return r.planned.id; };
    const ok = add('2026-12-10');
    const past = add('2026-12-01');
    const far = add('2027-04-01');
    const strength = add('2026-12-10', { ...easy, sport: 'strength', sections: [] });
    const invalid = add('2026-12-10', { ...easy, sections: [] });
    const { call, calls } = fakeCoros({ createScheduledWorkout: 'Created. idInPlan: 60', updateScheduledWorkout: 'Updated. idInPlan: 61' });
    const sent = await sendPlanned(f, [ok, past, far, strength, invalid, 'none'], call, TODAY);
    expect(sent.report).toMatchObject({ sent: 1, updated: 0, moved: [], stopped: null });
    expect(sent.report.skipped.map((s) => s.reason)).toEqual(['past', 'far', 'sport', 'invalid']);
    expect(calls[0]).toEqual({ name: 'createScheduledWorkout', args: { date: '20261210', course: EASY_COURSE } });
    const done = sent.file.schedule.find((p) => p.id === ok)!;
    expect(done.workout.coros).toEqual({ date: '2026-12-10', idInPlan: '60', sum: sumOf(easy) });
    // Sent again unchanged: nothing; changed: changed there; moved: made on the new day.
    expect((await sendPlanned(sent.file, [ok], call, TODAY)).report.skipped[0].reason).toBe('same');
    const changed = { ...sent.file, schedule: sent.file.schedule.map((p) => (p.id === ok ? { ...p, workout: { ...p.workout, name: 'Easy 7 km' } } : p)) };
    const up = await sendPlanned(changed, [ok], call, TODAY);
    expect(up.report.updated).toBe(1);
    expect(calls.at(-1)).toMatchObject({ name: 'updateScheduledWorkout', args: { date: '20261210', idInPlan: '60' } });
    expect(up.file.schedule.find((p) => p.id === ok)!.workout.coros?.idInPlan).toBe('61');
    const moved = { ...sent.file, schedule: sent.file.schedule.map((p) => (p.id === ok ? { ...p, day: '2026-12-12' } : p)) };
    const mv = await sendPlanned(moved, [ok], call, TODAY);
    expect(mv.report.moved).toEqual([{ name: 'Easy 6 km', from: '2026-12-10', to: '2026-12-12' }]);
    // A workout of a plan of COROS is changed in the COROS app; a refusal stops.
    const ofPlan = { ...changed, schedule: changed.schedule.map((p) => (p.id === ok ? { ...p, workout: { ...p.workout, coros: { ...p.workout.coros!, planId: '9' } } } : p)) };
    expect((await sendPlanned(ofPlan, [ok], call, TODAY)).report.skipped[0].reason).toBe('plan');
    expect((await sendPlanned(f, [ok], fakeCoros({}, { createScheduledWorkout: 'No' }).call, TODAY)).report.stopped).toBe('No');
    expect((await sendPlanned(changed, [ok], fakeCoros({}, { updateScheduledWorkout: 'No' }).call, TODAY)).report.stopped).toBe('No');
  });

  it('COROS gone in the middle of a sending: what was sent is kept as sent', async () => {
    let f: PlanFile = EMPTY_PLAN;
    const ids: string[] = [];
    for (const day of ['2026-12-10', '2026-12-11', '2026-12-12']) { const r = addPlanned(f, day, easy); f = r.file; ids.push(r.planned.id); }
    let n = 0;
    const call: CallTool = async () => { if (++n > 1) throw new Error('no network'); return { text: 'Created. idInPlan: 60', isError: false }; };
    const { file, report } = await sendPlanned(f, ids, call, TODAY);
    expect(report).toMatchObject({ sent: 1, stopped: 'no network' });
    expect(waitingForCoros(file, TODAY).planned.map((p) => p.id)).toEqual(ids.slice(1));
    // Moved here, the one sent waits again; none sent yet, the failure is told as one.
    expect(waitingForCoros(movePlanned(file, ids[0], '2026-12-14'), TODAY).planned).toHaveLength(3);
    await expect(sendPlanned(file, ids.slice(1), call, TODAY)).rejects.toThrow('no network');
  });

  it('A workout into COROS’s library: made, then changed', async () => {
    const f: PlanFile = { ...EMPTY_PLAN, library: [easy, { ...easy, id: 's', sport: 'bike' }, { ...easy, id: 'x', sections: [] }] };
    const { call, calls } = fakeCoros({ createSingleWorkout: 'Saved. Workout ID: 77', updateWorkoutDetails: 'Updated.' });
    const made = await sendWorkout(f, 'e', call);
    expect(made.report.sent).toBe(1);
    expect(made.file.library[0].coros).toEqual({ workoutId: '77', sum: sumOf(easy) });
    expect((await sendWorkout(made.file, 'e', call)).report.skipped[0].reason).toBe('same');
    const edited = { ...made.file, library: made.file.library.map((w, i) => (i === 0 ? { ...w, name: 'Easy 8 km' } : w)) };
    expect((await sendWorkout(edited, 'e', call)).report.updated).toBe(1);
    expect(calls.at(-1)).toMatchObject({ name: 'updateWorkoutDetails', args: { workoutId: '77' } });
    expect((await sendWorkout(f, 's', call)).report.skipped[0].reason).toBe('sport');
    expect((await sendWorkout(f, 'x', call)).report.skipped[0].reason).toBe('invalid');
    expect((await sendWorkout(f, 'none', call)).file).toBe(f);
    expect((await sendWorkout(f, 'e', fakeCoros({}, { createSingleWorkout: 'No' }).call)).report.stopped).toBe('No');
  });

  it('A plan of weeks as a plan of COROS from a start day', async () => {
    const plan: TrainingPlan = { id: 'p', name: '10K', overview: '', weeks: 4, phases: [{ phase: 'base', weeks: 3 }, { phase: 'race', weeks: 1 }], days: [{ day: 0, workouts: [easy] }, { day: 3, workouts: [easy, { ...easy, sport: 'strength', sections: [] }] }, { day: 26, workouts: [easy] }] };
    const f: PlanFile = { ...EMPTY_PLAN, plans: [plan] };
    // From Wednesday 9 Dec: its Monday left out, Thursday is day 1 of COROS's.
    expect(periodization(plan, '2026-12-09')).toEqual([
      { phaseType: 2, startDate: 20261209, endDate: 20261227, durationWeeks: 3 }, { phaseType: 5, startDate: 20261228, endDate: 20270103, durationWeeks: 1 },
    ]);
    const { call, calls } = fakeCoros({ createTrainingPlan: 'Created. Plan ID: 99' });
    const sent = await sendPlan(f, 'p', '2026-12-09', call, TODAY);
    expect(sent.problems).toEqual([]);
    const args = calls[0].args as { planInfo: Record<string, unknown>; courseList: { dayNo: number }[] };
    expect(args.planInfo).toEqual({ planName: '10K', planOverview: '10K', planStartDate: 20261209, totalWeeks: 4 });
    expect(args.courseList.map((c) => c.dayNo)).toEqual([1, 24]);
    expect(sent.file.plans[0].coros).toEqual({ planId: '99', sum: planSum(plan), start: '2026-12-09', status: 'In progress' });
    // What COROS would refuse: its weeks, a start too far or past, a last week empty, a workout it would refuse.
    expect(planProblems({ ...plan, weeks: 2 }, '2026-12-09', TODAY)).toEqual(['weeks', 'lastWeek']);
    expect(planProblems(plan, '2026-12-30', TODAY)).toEqual(['start']);
    expect(planProblems({ ...plan, days: [{ day: 0, workouts: [easy] }] }, '2026-12-09', TODAY)).toEqual(['empty']);
    expect(planProblems({ ...plan, days: [...plan.days, { day: 5, workouts: [{ ...easy, sections: [] }] }] }, TODAY, TODAY)).toEqual(['invalid']);
    expect((await sendPlan(f, 'p', '2026-12-30', call, TODAY)).problems).toEqual(['start']);
    expect((await sendPlan(f, 'none', '2026-12-09', call, TODAY)).file).toBe(f);
    expect((await sendPlan(f, 'p', '2026-12-09', fakeCoros({}, { createTrainingPlan: 'No' }).call, TODAY)).report.stopped).toBe('No');
    // Phases not adding up to the plan's weeks: one phase, the base.
    expect(periodization({ ...plan, phases: [] }, '2026-12-07')).toEqual([{ phaseType: 2, startDate: 20261207, endDate: 20270103, durationWeeks: 4 }]);
  });
});
